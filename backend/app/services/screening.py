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
        result = scoring_service.score_resume(app["resume_text"], parsed_jd, get_settings()["weights"])
    except Exception as exc:  # noqa: BLE001
        logger.exception("Screening failed for application %s", application_id)
        sb.table("application").update({"screening_status": "Failed", "screening_error": str(exc)[:500]}).eq(
            "id", application_id).execute()
        log_activity("Resume scoring failed", application_id=application_id, category="engine",
                     details={"error": str(exc)[:300]})
        return

    update = {
        "match_score": result["final_score"],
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


def rescore_job(job_id: str) -> int:
    """Re-score every open application for a job (e.g. after weight changes)."""
    sb = get_supabase_admin()
    job = sb.table("job_posting").select("*").eq("id", job_id).single().execute().data
    parsed = scoring_service.parse_job(job)
    sb.table("job_posting").update({"parsed_jd": parsed}).eq("id", job_id).execute()
    rows = sb.table("application").select("id").eq("job_id", job_id).not_.in_(
        "status", ["Rejected", "Withdrawn", "Hired"]).execute().data
    for row in rows:
        screen_application(row["id"])
    log_activity(f"Engine refresh re-scored {len(rows)} candidates for {job['req_code']}", category="engine",
                 details={"job_id": job_id})
    return len(rows)
