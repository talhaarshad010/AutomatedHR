"""
Interview rounds: scheduling (HR → Technical → CEO), the calendar, and the
AI transcript analyzer that scores a round and advances the pipeline.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status

from ..core.auth import get_current_user, require_recruiter, require_staff
from ..core.supabase_client import get_supabase_admin
from ..schemas.ats import InterviewCreate, InterviewUpdate, ManualRoundScore, TranscriptAnalysisRequest, as_jsonable
from ..schemas.auth import CurrentUser
from ..services import gemini, scoring_service
from ..services.activity import log_activity
from ..services.ats_common import ensure_application_access, get_application_or_404, get_candidate_for_user, get_job_or_404, is_staff
from ..services.pipeline import ROUND_LABEL, ROUND_STATUS, ensure_can_schedule, notify_candidate, passes, recalculate
from ..services.system_settings import get_settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/interviews", tags=["Interviews"])

_ROUND_FIELDS = (
    "*, application:application_id(id, status, match_score, combined_score, job_id, candidate_id, "
    "candidate:candidate_id(first_name, last_name, email), job:job_id(title, req_code))"
)


def _get_round_or_404(round_id: str) -> dict[str, Any]:
    rows = get_supabase_admin().table("interview_round").select(_ROUND_FIELDS).eq("id", round_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Interview round not found.")
    return rows[0]


def _flatten(row: dict[str, Any]) -> dict[str, Any]:
    app = row.get("application") or {}
    cand = app.get("candidate") or {}
    job = app.get("job") or {}
    row["candidate_name"] = f"{cand.get('first_name', '')} {cand.get('last_name', '')}".strip()
    row["candidate_email"] = cand.get("email")
    row["job_title"] = job.get("title")
    row["req_code"] = job.get("req_code")
    row["round_label"] = ROUND_LABEL.get(row["round_type"], row["round_type"])
    return row


def _keyword_analysis(transcript: str, job: dict[str, Any]) -> dict[str, Any]:
    required = (job.get("parsed_jd") or {}).get("skills") or job.get("skills") or []
    if not required:
        return {"matched": [], "missing": [], "coverage": None}
    overlap = scoring_service.skill_overlap(required, [], transcript)
    return {
        "matched": overlap["matched_skills"] + overlap.get("semantic_matched_skills", []),
        "missing": overlap["missing_skills"],
        "coverage": round(float(overlap["match_percentage"]), 1),
    }


def _talk_ratio(transcript: str) -> dict[str, int]:
    """Rough share of words spoken by interviewer vs candidate."""
    counts = {"interviewer": 0, "candidate": 0}
    speaker = None
    for line in transcript.splitlines():
        match = re.match(r"\s*(interviewer|candidate|q|a)\s*[:\-]", line, re.IGNORECASE)
        if match:
            tag = match.group(1).lower()
            speaker = "interviewer" if tag in ("interviewer", "q") else "candidate"
            line = line[match.end():]
        if speaker:
            counts[speaker] += len(line.split())
    total = sum(counts.values()) or 1
    return {k: round(100 * v / total) for k, v in counts.items()}


# ── Read ──────────────────────────────────────────────────────────

@router.get("")
async def list_interviews(
    status_filter: str | None = Query(None, alias="status"),
    upcoming: bool = False,
    application_id: UUID | None = None,
    current_user: CurrentUser = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """Staff see every round; candidates see their own scheduled rounds."""
    sb = get_supabase_admin()
    query = sb.table("interview_round").select(_ROUND_FIELDS)
    if application_id:
        query = query.eq("application_id", str(application_id))
    if status_filter:
        query = query.eq("status", status_filter)
    if upcoming:
        query = query.gte("scheduled_at", datetime.now(timezone.utc).isoformat()).eq("status", "Scheduled")
    rows = [_flatten(r) for r in query.order("scheduled_at").execute().data]
    if is_staff(current_user):
        return rows
    candidate = get_candidate_for_user(current_user, required=False)
    if not candidate:
        return []
    mine = [r for r in rows if (r.get("application") or {}).get("candidate_id") == candidate["id"]]
    keep = ("id", "round_type", "round_label", "scheduled_at", "duration_minutes", "status", "meeting_link",
            "interviewer_name", "job_title", "req_code", "application_id", "passed")
    return [{k: r.get(k) for k in keep} for r in mine]


@router.get("/{round_id}")
async def get_interview(round_id: UUID, _user: CurrentUser = Depends(require_staff)) -> dict[str, Any]:
    row = _flatten(_get_round_or_404(str(round_id)))
    app = row["application"]
    job = get_job_or_404(app["job_id"])
    row["job_skills"] = (job.get("parsed_jd") or {}).get("skills") or job.get("skills") or []
    row["settings"] = {k: get_settings()[k] for k in ("promotion_threshold", "resume_weight")}
    return row


# ── Schedule / update ─────────────────────────────────────────────

@router.post("", status_code=status.HTTP_201_CREATED)
async def schedule_interview(
    payload: InterviewCreate,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    sb = get_supabase_admin()
    application = get_application_or_404(str(payload.application_id))
    round_type = payload.round_type.value
    ensure_can_schedule(application, round_type)

    data = as_jsonable(payload)
    data["interviewer_id"] = str(current_user.user_id)
    data["interviewer_name"] = payload.interviewer_name or current_user.full_name or current_user.email
    # A previously cancelled round of the same type is replaced
    sb.table("interview_round").delete().eq("application_id", application["id"]).eq("round_type", round_type).eq(
        "status", "Cancelled").execute()
    row = sb.table("interview_round").insert(data).execute().data[0]
    sb.table("application").update({"status": ROUND_STATUS[round_type]}).eq("id", application["id"]).execute()

    when = payload.scheduled_at.strftime("%A, %d %B %Y at %H:%M %Z").strip()
    log_activity(f"{ROUND_LABEL[round_type]} scheduled for {when}", application_id=application["id"], actor=current_user,
                 details={"round_id": row["id"]})
    job = get_job_or_404(application["job_id"])
    body = (f"Your {ROUND_LABEL[round_type]} for the {job['title']} role is scheduled for {when} "
            f"({payload.duration_minutes} minutes) with {data['interviewer_name']}.")
    if payload.meeting_link:
        body += f"\nJoin link: {payload.meeting_link}"
    if notify_candidate(background_tasks, application["id"], f"Interview scheduled — {job['title']}",
                        "Your interview is scheduled", body):
        log_activity("Interview invitation emailed to candidate", application_id=application["id"], category="email")
    return row


@router.patch("/{round_id}")
async def update_interview(
    round_id: UUID,
    payload: InterviewUpdate,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    existing = _get_round_or_404(str(round_id))
    changes = as_jsonable(payload)
    if not changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No fields provided to update.")
    if existing["status"] == "Completed" and changes.get("status") != "Completed":
        raise HTTPException(status.HTTP_409_CONFLICT, "A completed round cannot be rescheduled or cancelled.")
    row = get_supabase_admin().table("interview_round").update(changes).eq("id", existing["id"]).execute().data[0]
    app_id = existing["application_id"]
    label = ROUND_LABEL[existing["round_type"]]
    if changes.get("status") == "Cancelled":
        log_activity(f"{label} cancelled", application_id=app_id, actor=current_user)
        notify_candidate(background_tasks, app_id, "Interview cancelled", "Interview cancelled",
                         f"Your {label} has been cancelled. Our team will contact you with next steps.")
    elif "scheduled_at" in changes:
        log_activity(f"{label} rescheduled", application_id=app_id, actor=current_user)
        notify_candidate(background_tasks, app_id, "Interview rescheduled", "Interview rescheduled",
                         f"Your {label} has been moved to {payload.scheduled_at:%A, %d %B %Y at %H:%M}.")
    return row


# ── Evaluation ────────────────────────────────────────────────────

def _store_evaluation(
    round_row: dict[str, Any],
    score: float,
    evaluation: dict[str, Any],
    transcript: str | None,
    actor: CurrentUser,
    background_tasks: BackgroundTasks,
) -> dict[str, Any]:
    sb = get_supabase_admin()
    threshold = get_settings()["promotion_threshold"]
    passed = passes(score, threshold)
    update = {
        "score": round(score, 2), "passed": passed, "evaluation": evaluation, "status": "Completed",
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
    }
    if transcript is not None:
        update["transcript"] = transcript
    updated_round = sb.table("interview_round").update(update).eq("id", round_row["id"]).execute().data[0]
    app = recalculate(round_row["application_id"])

    label = ROUND_LABEL[round_row["round_type"]]
    outcome = "passed" if passed else "below threshold"
    log_activity(f"{label} scored {score:.1f}/10 — {outcome}", application_id=round_row["application_id"],
                 actor=actor, details={"round_id": round_row["id"], "threshold": threshold})
    if passed and round_row["round_type"] == "CEO":
        notify_candidate(background_tasks, round_row["application_id"], "Great news on your application",
                         "You're a finalist!", "You have successfully completed all interview rounds. "
                         "Our team will be in touch shortly about next steps.")
    elif passed:
        notify_candidate(background_tasks, round_row["application_id"], "You've advanced to the next round",
                         "You've advanced!", f"Congratulations — you passed the {label}. We'll schedule your next round soon.")
    return {
        "round": updated_round,
        "application": {k: app.get(k) for k in ("id", "status", "match_score", "interview_score", "combined_score")},
        "threshold": threshold,
        "passed": passed,
    }


@router.post("/{round_id}/analyze")
def analyze_transcript(
    round_id: UUID,
    payload: TranscriptAnalysisRequest,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    """Run the Gemini evaluator on a transcript, score the round and advance the pipeline."""
    round_row = _get_round_or_404(str(round_id))
    if round_row["status"] == "Cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "This round was cancelled.")
    job = get_job_or_404(round_row["application"]["job_id"])
    try:
        if round_row["round_type"] == "HR":
            ai = gemini.evaluate_behavioral(payload.transcript)
            mode = "behavioral"
        else:
            context = f"{job['title']} — {ROUND_LABEL[round_row['round_type']]}"
            ai = gemini.evaluate_technical(context, payload.transcript)
            mode = "technical"
    except gemini.GeminiUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))

    score = float(ai["scores"]["overall_score"])
    score = max(0.0, min(10.0, score))
    evaluation = {
        "mode": mode,
        "ai": ai,
        "keywords": _keyword_analysis(payload.transcript, job),
        "talk_ratio": _talk_ratio(payload.transcript),
        "word_count": len(payload.transcript.split()),
    }
    return {**_store_evaluation(round_row, score, evaluation, payload.transcript, current_user, background_tasks),
            "evaluation": evaluation}


@router.post("/{round_id}/score")
def manual_score(
    round_id: UUID,
    payload: ManualRoundScore,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    """Record a score by hand (when no transcript is available)."""
    round_row = _get_round_or_404(str(round_id))
    if round_row["status"] == "Cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "This round was cancelled.")
    evaluation = {"mode": "manual", "notes": payload.notes}
    return _store_evaluation(round_row, payload.score, evaluation, None, current_user, background_tasks)
