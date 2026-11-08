"""
Job postings: HR authoring (draft → publish → close), the live
"Estimated Match" analysis for the editor, and candidate recommendations.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from fastapi.concurrency import run_in_threadpool

from ..core.auth import get_current_user, require_candidate, require_recruiter, require_staff
from ..core.supabase_client import get_supabase_admin
from ..schemas.ats import JobCreate, JobDraftAnalysis, JobStatus, JobUpdate, as_jsonable
from ..schemas.auth import CurrentUser
from ..services import scoring_service
from ..services.activity import log_activity
from ..services.ats_common import get_candidate_for_user, get_job_or_404, get_profile, is_staff
from ..services.change_log import ChangeTracker
from ..services.screening import queue_rescore, rescore_applications

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/jobs", tags=["Jobs"])

_PUBLIC_FIELDS = (
    "id, req_code, title, department, location, work_mode, employment_type, salary_min, salary_max, "
    "description, requirements, skills, min_years, degree, custom_questions, status, published_at, created_at"
)


def _with_counts(jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach applicant counts per job (one query)."""
    if not jobs:
        return jobs
    ids = [j["id"] for j in jobs]
    rows = get_supabase_admin().table("application").select("job_id, status").in_("job_id", ids).execute().data
    counts: dict[str, dict[str, int]] = {}
    for r in rows:
        c = counts.setdefault(r["job_id"], {"total": 0, "active": 0})
        c["total"] += 1
        if r["status"] not in ("Rejected", "Withdrawn", "Hired"):
            c["active"] += 1
    for j in jobs:
        c = counts.get(j["id"], {"total": 0, "active": 0})
        j["applicant_count"] = c["total"]
        j["active_applicant_count"] = c["active"]
    return jobs


def _publish(job: dict[str, Any]) -> dict[str, Any]:
    parsed = scoring_service.parse_job(job)
    result = get_supabase_admin().table("job_posting").update({
        "status": JobStatus.PUBLISHED.value,
        "parsed_jd": parsed,
        "published_at": job.get("published_at") or datetime.now(timezone.utc).isoformat(),
    }).eq("id", job["id"]).execute()
    return result.data[0]


# ── List / read ───────────────────────────────────────────────────

@router.get("")
async def list_jobs(
    status_filter: JobStatus | None = Query(None, alias="status"),
    q: str | None = Query(None, max_length=100),
    department: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """Staff see every posting; everyone else sees published ones."""
    sb = get_supabase_admin()
    query = sb.table("job_posting").select("*" if is_staff(current_user) else _PUBLIC_FIELDS)
    if not is_staff(current_user):
        query = query.eq("status", JobStatus.PUBLISHED.value)
    elif status_filter:
        query = query.eq("status", status_filter.value)
    if department:
        query = query.eq("department", department)
    if q:
        query = query.ilike("title", f"%{q}%")
    jobs = query.order("created_at", desc=True).execute().data
    if is_staff(current_user):
        for j in jobs:
            j.pop("parsed_jd", None)
        return _with_counts(jobs)
    return jobs


@router.get("/recommended")
def recommended_jobs(
    limit: int = Query(6, ge=1, le=20),
    current_user: CurrentUser = Depends(require_candidate),
) -> list[dict[str, Any]]:
    """Published jobs ranked by skill overlap with the candidate's profile."""
    sb = get_supabase_admin()
    profile = get_profile(str(current_user.user_id)) or {}
    candidate = get_candidate_for_user(current_user, required=False)
    applied: set[str] = set()
    if candidate:
        applied = {r["job_id"] for r in sb.table("application").select("job_id").eq("candidate_id", candidate["id"]).execute().data}

    jobs = sb.table("job_posting").select(_PUBLIC_FIELDS + ", parsed_jd").eq("status", "Published").execute().data
    skills = profile.get("skills") or []
    text = profile.get("resume_text") or ""
    ranked = []
    for job in jobs:
        if job["id"] in applied:
            continue
        required = (job.get("parsed_jd") or {}).get("skills") or job.get("skills") or []
        overlap = scoring_service.skill_overlap(required, skills, text) if (skills or text) else {
            "match_percentage": 0.0, "matched_skills": [], "missing_skills": required}
        job.pop("parsed_jd", None)
        ranked.append({
            **job,
            "match_percentage": round(float(overlap["match_percentage"]), 1),
            "matched_skills": overlap["matched_skills"],
            "missing_skills": overlap["missing_skills"],
        })
    ranked.sort(key=lambda j: j["match_percentage"], reverse=True)
    return ranked[:limit]


@router.post("/analyze-draft")
def analyze_draft(
    payload: JobDraftAnalysis,
    _user: CurrentUser = Depends(require_staff),
) -> dict[str, Any]:
    """Keyword coverage and suggestions for an unsaved posting."""
    return scoring_service.analyze_draft(payload.model_dump())


@router.get("/{job_id}")
async def get_job(job_id: UUID, current_user: CurrentUser = Depends(get_current_user)) -> dict[str, Any]:
    job = get_job_or_404(str(job_id))
    if not is_staff(current_user):
        if job["status"] != JobStatus.PUBLISHED.value:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Job posting not found.")
        job.pop("parsed_jd", None)
        job.pop("created_by", None)
        candidate = get_candidate_for_user(current_user, required=False)
        job["my_application"] = None
        if candidate:
            rows = get_supabase_admin().table("application").select("id, status, applied_at").eq(
                "candidate_id", candidate["id"]).eq("job_id", job["id"]).limit(1).execute().data
            job["my_application"] = rows[0] if rows else None
        return job
    return _with_counts([job])[0]


# ── Write ─────────────────────────────────────────────────────────

@router.post("", status_code=status.HTTP_201_CREATED)
def create_job(payload: JobCreate, current_user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    data = as_jsonable(payload)
    data.pop("publish", None)
    if payload.scoring_weights:
        data["scoring_weights"] = payload.scoring_weights.normalised()
    data["created_by"] = str(current_user.user_id)
    job = get_supabase_admin().table("job_posting").insert(data).execute().data[0]
    if payload.publish:
        job = _publish(job)
    log_activity(f"Job {job['req_code']} '{job['title']}' {'published' if payload.publish else 'saved as draft'}",
                 actor=current_user, category="jobs", details={"job_id": job["id"]})
    return job


@router.patch("/{job_id}")
def update_job(
    job_id: UUID,
    payload: JobUpdate,
    response: Response,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    job = get_job_or_404(str(job_id))
    changes = as_jsonable(payload)
    if not changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No fields provided to update.")
    if payload.scoring_weights:
        changes["scoring_weights"] = payload.scoring_weights.normalised()
    merged = {**job, **changes}
    if merged.get("salary_min") is not None and merged.get("salary_max") is not None and merged["salary_max"] < merged["salary_min"]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Maximum salary must be at least the minimum salary.")
    tracker = ChangeTracker(f"Edited job {job['req_code']}: {job['title']}", current_user)
    tracker.capture("job_posting", job["id"])
    updated = get_supabase_admin().table("job_posting").update(changes).eq("id", job["id"]).execute().data[0]
    if updated["status"] == JobStatus.PUBLISHED.value:
        updated = _publish(updated)  # keep the cached parse in sync with edits
    tracker.commit(response)
    if "scoring_weights" in changes and changes["scoring_weights"] != job.get("scoring_weights"):
        ids = queue_rescore(job["id"])
        if ids:
            background_tasks.add_task(rescore_applications, job["id"], ids)
    return updated


@router.post("/{job_id}/publish")
def publish_job(job_id: UUID, response: Response, current_user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    job = get_job_or_404(str(job_id))
    if not job["title"] or not (job["description"] or job["skills"]):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Add a description or skills before publishing.")
    tracker = ChangeTracker(f"Published job {job['req_code']}: {job['title']}", current_user)
    tracker.capture("job_posting", job["id"])
    published = _publish(job)
    tracker.commit(response)
    log_activity(f"Job {job['req_code']} '{job['title']}' published", actor=current_user, category="jobs",
                 details={"job_id": job["id"]})
    return published


@router.post("/{job_id}/close")
async def close_job(job_id: UUID, response: Response, current_user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    job = get_job_or_404(str(job_id))
    tracker = ChangeTracker(f"Closed job {job['req_code']}: {job['title']}", current_user)
    tracker.capture("job_posting", job["id"])
    result = get_supabase_admin().table("job_posting").update({"status": JobStatus.CLOSED.value}).eq("id", job["id"]).execute()
    tracker.commit(response)
    log_activity(f"Job {job['req_code']} '{job['title']}' closed", actor=current_user, category="jobs",
                 details={"job_id": job["id"]})
    return result.data[0]


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job(job_id: UUID, _user: CurrentUser = Depends(require_recruiter)) -> None:
    job = get_job_or_404(str(job_id))
    sb = get_supabase_admin()
    if job["status"] != JobStatus.DRAFT.value:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only draft postings can be deleted; close it instead.")
    if sb.table("application").select("id").eq("job_id", job["id"]).limit(1).execute().data:
        raise HTTPException(status.HTTP_409_CONFLICT, "This posting has applications; close it instead.")
    sb.table("job_posting").delete().eq("id", job["id"]).execute()
