"""Background screening: score an application's resume against its job."""

from __future__ import annotations

import logging
from typing import Any

from ..core.supabase_client import get_supabase_admin
from . import scoring_service
from .activity import log_activity
from .pipeline import recalculate
from .system_settings import get_settings

logger = logging.getLogger(__name__)


def ensure_parsed_jd(job: dict[str, Any]) -> dict[str, Any]:
    if job.get("parsed_jd"):
        return job["parsed_jd"]
    parsed = scoring_service.parse_job(job)
    get_supabase_admin().table("job_posting").update({"parsed_jd": parsed}).eq("id", job["id"]).execute()
    return parsed


def screen_application(application_id: str) -> None:
    """Score one application. Safe to run as a FastAPI background task."""
    sb = get_supabase_admin()
    app = sb.table("application").select("*, job:job_id(*)").eq("id", application_id).single().execute().data
    if not app.get("resume_text"):
        sb.table("application").update({
            "screening_status": "Failed", "screening_error": "No resume text available to score.",
        }).eq("id", application_id).execute()
        return

    sb.table("application").update({"screening_status": "Processing", "screening_error": None}).eq("id", application_id).execute()
    try:
        parsed_jd = ensure_parsed_jd(app["job"])
        result = scoring_service.score_resume(
            app["resume_text"], parsed_jd, get_settings()["weights"], app["job"].get("scoring_weights"))
    except Exception as exc:  # noqa: BLE001
        logger.exception("Screening failed for application %s", application_id)
        sb.table("application").update({"screening_status": "Failed", "screening_error": str(exc)[:500]}).eq(
            "id", application_id).execute()
        log_activity("Resume scoring failed", application_id=application_id, category="engine",
                     details={"error": str(exc)[:300]})
        return

    # An HR override stands until HR changes it; re-scoring only refreshes the breakdown
    overrides = sb.table("score_override").select("override_score").eq("application_id", application_id).order(
        "created_at", desc=True).limit(1).execute().data
    update = {
        "match_score": float(overrides[0]["override_score"]) if overrides else result["final_score"],
        "score_breakdown": {**result["breakdown"], "candidate_profile": result["candidate_profile"]},
        "explanation": result["explanation"],
        "knockout_failed": bool(result["knockout"]["failed"]),
        "knockout_reason": result["knockout"]["reason"],
        "screening_status": "Completed",
    }
    if app["status"] == "Applied":
        update["status"] = "Screening"
    sb.table("application").update(update).eq("id", application_id).execute()
    recalculate(application_id)
    log_activity(
        f"Match score {result['final_score']:.1f}% generated for {app['job']['req_code']}",
        application_id=application_id, category="engine",
        details={"elapsed_ms": result["elapsed_ms"], "knockout": result["knockout"]},
    )


def open_application_ids(job_id: str | None = None) -> list[str]:
    query = get_supabase_admin().table("application").select("id").not_.in_("status", ["Rejected", "Withdrawn", "Hired"])
    if job_id:
        query = query.eq("job_id", job_id)
    return [r["id"] for r in query.execute().data]


def queue_rescore(job_id: str | None = None) -> list[str]:
    """Mark open applications as pending so the UI shows progress straight away."""
    ids = open_application_ids(job_id)
    if ids:
        get_supabase_admin().table("application").update({"screening_status": "Pending", "screening_error": None}).in_(
            "id", ids).execute()
    return ids


def rescore_applications(job_id: str | None, application_ids: list[str]) -> None:
    """Background task: re-parse the posting(s) and re-score the given applications."""
    sb = get_supabase_admin()
    query = sb.table("job_posting").select("*").neq("status", "Draft")
    if job_id:
        query = query.eq("id", job_id)
    for job in query.execute().data:
        try:
            parsed = scoring_service.parse_job(job)
            sb.table("job_posting").update({"parsed_jd": parsed}).eq("id", job["id"]).execute()
        except Exception:  # noqa: BLE001 — the cached parse is still usable
            logger.exception("Could not re-parse job %s", job["id"])
    for application_id in application_ids:
        screen_application(application_id)
    log_activity(f"Scores refreshed for {len(application_ids)} candidates", category="engine", details={"job_id": job_id})
