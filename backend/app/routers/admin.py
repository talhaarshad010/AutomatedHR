"""Model configuration, engine status, intelligence logs and retraining."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response

from ..core.auth import get_current_hr_admin, require_staff
from ..core.config import settings
from ..core.supabase_client import get_supabase_admin
from ..ml.models.retrain import fit_weights
from ..schemas.ats import SettingsUpdate
from ..schemas.auth import CurrentUser
from ..services import gemini, scoring_service
from ..services.activity import log_activity
from ..services.change_log import ChangeTracker
from ..services.system_settings import get_settings, update_settings

router = APIRouter(prefix="/admin", tags=["Admin & Model Settings"])


@router.get("/settings")
async def read_settings(_user: CurrentUser = Depends(require_staff)) -> dict[str, Any]:
    return get_settings(force=True)


@router.put("/settings")
async def write_settings(payload: SettingsUpdate, response: Response, current_user: CurrentUser = Depends(get_current_hr_admin)) -> dict[str, Any]:
    changes = payload.model_dump(exclude_unset=True)
    if payload.weights is not None:
        changes["weights"] = payload.weights.normalised()
    if not changes:
        return get_settings(force=True)
    tracker = ChangeTracker("Changed scoring settings", current_user)
    tracker.capture("system_settings", 1)
    result = update_settings(changes, str(current_user.user_id))
    tracker.commit(response)
    log_activity("Scoring settings updated", actor=current_user, category="settings", details=changes)
    return result


@router.get("/engine-status")
async def engine_status(_user: CurrentUser = Depends(require_staff)) -> dict[str, Any]:
    sb = get_supabase_admin()
    pending = sb.table("application").select("id", count="exact").in_("screening_status", ["Pending", "Processing"]).execute()
    failed = sb.table("application").select("id", count="exact").eq("screening_status", "Failed").execute()
    overrides = sb.table("score_override").select("id", count="exact").execute()
    return {
        **scoring_service.engine_status(),
        "queue_pending": pending.count or 0,
        "screening_failed": failed.count or 0,
        "overrides_logged": overrides.count or 0,
        "smtp_configured": settings.smtp_configured,
        "gemini_configured": gemini.is_configured(),
        "gemini_model": settings.gemini_model,
    }


@router.get("/logs")
async def logs(
    category: str | None = None,
    limit: int = Query(30, ge=1, le=200),
    _user: CurrentUser = Depends(require_staff),
) -> list[dict[str, Any]]:
    query = get_supabase_admin().table("activity_log").select("*").order("created_at", desc=True).limit(limit)
    if category:
        query = query.eq("category", category)
    return query.execute().data


@router.post("/retrain")
def retrain(current_user: CurrentUser = Depends(get_current_hr_admin)) -> dict[str, Any]:
    """Learn new weights from HR overrides (active learning) and apply them if they fit."""
    overrides = get_supabase_admin().table("score_override").select("*").order("created_at", desc=True).limit(1000).execute().data
    for row in overrides:
        row["delta"] = float(row["delta"])
        row["override_score"] = float(row["override_score"])
    result = fit_weights(overrides)
    if result["status"] == "updated":
        current = get_settings(force=True)
        major, _, minor = current["model_version"].lstrip("v").partition(".")
        version = f"v{major}.{int(minor or 0) + 1}" if major.isdigit() else "v1.1"
        update_settings({"weights": result["weights"], "model_version": version}, str(current_user.user_id))
        result["model_version"] = version
    log_activity(f"Retraining {result['status']}: {result['message']}", actor=current_user, category="engine",
                 details={k: result[k] for k in ("weights", "mse", "samples")})
    return result


@router.post("/warmup", status_code=202)
async def warmup(background_tasks: BackgroundTasks, _user: CurrentUser = Depends(require_staff)) -> dict[str, str]:
    """Load the ML models in the background so the first scoring call is fast."""
    def _load() -> None:
        scoring_service.parse_job({"title": "Warmup", "description": "Build APIs with Python.", "skills": ["Python"]})
        scoring_service.score_resume("Python developer with 3 years building APIs.",
                                     scoring_service.parse_job({"title": "Dev", "skills": ["Python"]}))
    background_tasks.add_task(_load)
    return {"status": "warming"}
