"""
Interview pipeline rules: HR → Technical → CEO → Finalist.

* A round can be scheduled only when the previous round has passed.
* A round passes when its score (0–10) × 10 ≥ the promotion threshold.
* combined_score = resume_weight × match_score + (1 − resume_weight) × interview_score × 10
"""

from __future__ import annotations

import html
import logging
from typing import Any

from fastapi import BackgroundTasks, HTTPException, status

from ..core.config import settings
from ..core.supabase_client import get_supabase_admin
from .email_service import send_notification_email
from .system_settings import get_settings

logger = logging.getLogger(__name__)

ROUND_ORDER = ["HR", "Technical", "CEO"]
ROUND_STATUS = {"HR": "HR_Round", "Technical": "Technical_Round", "CEO": "CEO_Round"}
ROUND_LABEL = {"HR": "HR Round (Culture Fit)", "Technical": "Technical Round (Skill Depth)", "CEO": "CEO Round (Vision/Final)"}
CLOSED_STATUSES = {"Rejected", "Withdrawn", "Hired"}


def passes(score: float, threshold: int | None = None) -> bool:
    threshold = get_settings()["promotion_threshold"] if threshold is None else threshold
    return float(score) * 10 >= threshold


def compute_scores(match_score: float | None, round_scores: list[float], resume_weight: float) -> tuple[float | None, float | None]:
    """Return (interview_score 0–10, combined_score 0–100)."""
    interview = round(sum(round_scores) / len(round_scores), 2) if round_scores else None
    if match_score is None and interview is None:
        return None, None
    if interview is None:
        return None, round(float(match_score), 2)
    if match_score is None:
        return interview, round(interview * 10, 2)
    combined = resume_weight * float(match_score) + (1 - resume_weight) * interview * 10
    return interview, round(combined, 2)


def next_schedulable_round(rounds: list[dict[str, Any]]) -> str | None:
    """The next round type that may be scheduled, or None if the pipeline is done/blocked."""
    by_type = {r["round_type"]: r for r in rounds if r["status"] != "Cancelled"}
    for round_type in ROUND_ORDER:
        r = by_type.get(round_type)
        if r is None:
            return round_type
        if r.get("passed") is not True:
            return None  # current round still pending or failed
    return None


def get_rounds(application_id: str) -> list[dict[str, Any]]:
    result = (
        get_supabase_admin().table("interview_round").select("*")
        .eq("application_id", application_id).order("scheduled_at").execute()
    )
    return result.data or []


def ensure_can_schedule(application: dict[str, Any], round_type: str) -> None:
    if application["status"] in CLOSED_STATUSES:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Application is {application['status']}.")
    expected = next_schedulable_round(get_rounds(application["id"]))
    if expected != round_type:
        detail = (
            f"The {round_type} round is locked — the {expected} round comes next."
            if expected else f"The {round_type} round is locked until the previous round is passed."
        )
        raise HTTPException(status.HTTP_409_CONFLICT, detail)


def recalculate(application_id: str) -> dict[str, Any]:
    """Recompute interview/combined scores and advance status after an evaluation."""
    sb = get_supabase_admin()
    app = sb.table("application").select("*").eq("id", application_id).single().execute().data
    rounds = get_rounds(application_id)
    scored = [float(r["score"]) for r in rounds if r.get("score") is not None]
    interview, combined = compute_scores(app.get("match_score"), scored, get_settings()["resume_weight"])
    update: dict[str, Any] = {"interview_score": interview, "combined_score": combined}

    ceo = next((r for r in rounds if r["round_type"] == "CEO" and r["status"] != "Cancelled"), None)
    if ceo and ceo.get("passed") is True and app["status"] not in CLOSED_STATUSES | {"Offered"}:
        update["status"] = "Finalist"
    sb.table("application").update(update).eq("id", application_id).execute()
    return {**app, **update}


# ── Candidate notifications ──────────────────────────────────────

def candidate_contact(application_id: str) -> tuple[str, str, str]:
    """Return (email, full name, job title) for an application."""
    row = (
        get_supabase_admin().table("application")
        .select("candidate:candidate_id(first_name,last_name,email), job:job_id(title)")
        .eq("id", application_id).single().execute().data
    )
    cand = row["candidate"]
    return cand["email"], f"{cand['first_name']} {cand['last_name']}".strip(), row["job"]["title"]


def notify_candidate(
    background_tasks: BackgroundTasks,
    application_id: str,
    subject: str,
    headline: str,
    body: str,
    force: bool = False,
) -> bool:
    """Notify the candidate in-app, and queue an email when auto-email is enabled (or ``force``)."""
    _notify_in_app(application_id, headline, body)
    if not force and not get_settings()["auto_email"]:
        return False
    try:
        email, name, _ = candidate_contact(application_id)
    except Exception:  # noqa: BLE001
        logger.exception("Could not resolve candidate for application %s", application_id)
        return False
    background_tasks.add_task(
        send_notification_email,
        to_email=email,
        subject=subject,
        template_name="ats_update",
        context={
            "headline": html.escape(headline),
            "candidate_name": html.escape(name),
            "body_html": "".join(f"<p>{html.escape(p)}</p>" for p in body.split("\n") if p.strip()),
            "cta_url": f"{settings.frontend_url}/candidate",
            "cta_label": "Open Candidate Portal",
        },
    )
    return True


def _notify_in_app(application_id: str, title: str, body: str) -> None:
    from .notifications import notify_user

    try:
        row = (
            get_supabase_admin().table("application").select("candidate:candidate_id(user_id)")
            .eq("id", application_id).single().execute().data
        )
        user_id = (row.get("candidate") or {}).get("user_id")
    except Exception:  # noqa: BLE001
        return
    if user_id:
        notify_user(user_id, "application_update", title, body.split("\n")[0],
                    entity_type="application", entity_id=application_id)
