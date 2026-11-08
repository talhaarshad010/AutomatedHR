"""
Applications: candidates apply and track; HR ranks, reviews, overrides
scores, moves candidates through stages and hands finalists to Offers.
"""

from __future__ import annotations

import csv
import io
import json
import logging
from typing import Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from ..core.auth import get_current_user, require_candidate, require_recruiter, require_staff
from ..core.supabase_client import get_supabase_admin
from ..schemas.ats import ApplicationOfferCreate, ApplicationStatus, ApplicationStatusUpdate, ScoreOverride
from ..schemas.auth import CurrentUser
from ..schemas.offer import OfferCreate
from ..services import scoring_service
from ..services.activity import log_activity
from ..services.change_log import ChangeTracker
from ..services.ats_common import (
    RESUME_BUCKET,
    ensure_application_access,
    get_application_or_404,
    get_candidate_for_user,
    get_job_or_404,
    get_profile,
    is_staff,
    read_resume_upload,
    store_resume,
)
from ..services.pipeline import CLOSED_STATUSES, ROUND_LABEL, get_rounds, next_schedulable_round, notify_candidate, recalculate
from ..services.screening import screen_application
from ..services.storage import get_signed_url

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/applications", tags=["Applications"])

_LIST_FIELDS = (
    "id, candidate_id, job_id, status, screening_status, match_score, combined_score, interview_score, "
    "knockout_failed, knockout_reason, applied_at, updated_at, score_breakdown, "
    "candidate:candidate_id(first_name, last_name, email, phone), "
    "job:job_id(id, title, req_code, department, location)"
)

_STAGE_LABEL = {
    "Applied": "Applied", "Screening": "Screening", "HR_Round": "HR Round", "Technical_Round": "Technical Interview",
    "CEO_Round": "CEO Round", "Finalist": "Finalist", "Offered": "Offer Sent", "Hired": "Hired",
    "Rejected": "Rejected", "Withdrawn": "Withdrawn",
}


def _flatten(row: dict[str, Any]) -> dict[str, Any]:
    cand = row.pop("candidate", None) or {}
    breakdown = row.pop("score_breakdown", None) or {}
    row["candidate_name"] = f"{cand.get('first_name', '')} {cand.get('last_name', '')}".strip()
    row["candidate_email"] = cand.get("email")
    row["candidate_phone"] = cand.get("phone")
    row["stage_label"] = _STAGE_LABEL.get(row["status"], row["status"])
    skills = breakdown.get("skills") or {}
    row["matched_skills"] = skills.get("matched", [])
    row["missing_skills"] = skills.get("missing", [])
    return row


# ── Candidate side ────────────────────────────────────────────────

@router.post("", status_code=status.HTTP_201_CREATED)
async def apply(
    background_tasks: BackgroundTasks,
    job_id: UUID = Form(...),
    answers: str = Form("{}"),
    resume: UploadFile | None = File(None),
    current_user: CurrentUser = Depends(require_candidate),
) -> dict[str, Any]:
    """Apply to a published job with the profile resume or a new upload."""
    sb = get_supabase_admin()
    job = get_job_or_404(str(job_id))
    if job["status"] != "Published":
        raise HTTPException(status.HTTP_409_CONFLICT, "This job is not accepting applications.")
    candidate = get_candidate_for_user(current_user)
    if sb.table("application").select("id").eq("candidate_id", candidate["id"]).eq("job_id", job["id"]).limit(1).execute().data:
        raise HTTPException(status.HTTP_409_CONFLICT, "You have already applied to this job.")

    try:
        answers_obj = json.loads(answers or "{}")
        if not isinstance(answers_obj, dict):
            raise ValueError
    except ValueError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "answers must be a JSON object.")
    missing = [q["question"] for q in job.get("custom_questions") or []
               if q.get("required") and not str(answers_obj.get(q["id"], "")).strip()]
    if missing:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Please answer: {missing[0]}")

    profile = get_profile(str(current_user.user_id)) or {}
    if resume and resume.filename:
        content = await read_resume_upload(resume)
        text = await run_in_threadpool(scoring_service.extract_text_from_bytes, content, resume.filename)
        path = store_resume(content, resume.filename, str(current_user.user_id), resume.content_type)
        filename = resume.filename
    else:
        text, path, filename = profile.get("resume_text") or "", profile.get("resume_path"), profile.get("resume_filename")
    if not text.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Upload a resume (no readable resume on your profile).")

    application = sb.table("application").insert({
        "candidate_id": candidate["id"], "job_id": job["id"], "answers": answers_obj,
        "resume_path": path, "resume_filename": filename, "resume_text": text,
    }).execute().data[0]
    sb.table("candidate").update({"applied_job": job["title"], "resume_url": path}).eq("id", candidate["id"]).execute()

    log_activity(f"Applied to {job['title']} ({job['req_code']})", application_id=application["id"], actor=current_user)
    background_tasks.add_task(screen_application, application["id"])
    notify_candidate(background_tasks, application["id"], "application_received", "Application received",
                     f"Thank you for applying for {job['title']}. Our team will be in touch.")
    application.pop("resume_text", None)
    return application


@router.get("/mine")
async def my_applications(current_user: CurrentUser = Depends(require_candidate)) -> list[dict[str, Any]]:
    candidate = get_candidate_for_user(current_user, required=False)
    if not candidate:
        return []
    sb = get_supabase_admin()
    rows = sb.table("application").select(
        "id, job_id, status, screening_status, match_score, applied_at, updated_at, offer_id, "
        "job:job_id(id, title, req_code, department, location, work_mode)"
    ).eq("candidate_id", candidate["id"]).order("applied_at", desc=True).execute().data
    if rows:
        rounds = sb.table("interview_round").select(
            "id, application_id, round_type, scheduled_at, status, meeting_link, passed"
        ).in_("application_id", [r["id"] for r in rows]).neq("status", "Cancelled").execute().data
        for r in rows:
            r["stage_label"] = _STAGE_LABEL.get(r["status"], r["status"])
            r["rounds"] = [x for x in rounds if x["application_id"] == r["id"]]
    return rows


@router.post("/{application_id}/withdraw")
async def withdraw(application_id: UUID, current_user: CurrentUser = Depends(require_candidate)) -> dict[str, Any]:
    application = get_application_or_404(str(application_id))
    ensure_application_access(application, current_user)
    if application["status"] in CLOSED_STATUSES | {"Offered"}:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Application is already {application['status']}.")
    row = get_supabase_admin().table("application").update({"status": "Withdrawn"}).eq("id", application["id"]).execute().data[0]
    log_activity("Candidate withdrew the application", application_id=application["id"], actor=current_user)
    return row


# ── Staff side ────────────────────────────────────────────────────

def _ranked(job_id: UUID | None, stage: str | None, q: str | None) -> list[dict[str, Any]]:
    query = get_supabase_admin().table("application").select(_LIST_FIELDS)
    if job_id:
        query = query.eq("job_id", str(job_id))
    if stage == "active":
        query = query.not_.in_("status", ["Rejected", "Withdrawn"])
    elif stage == "interviewing":
        query = query.in_("status", ["HR_Round", "Technical_Round", "CEO_Round"])
    elif stage:
        query = query.eq("status", stage)
    rows = [_flatten(r) for r in query.execute().data]
    if q:
        needle = q.lower()
        rows = [r for r in rows if needle in r["candidate_name"].lower() or needle in (r["candidate_email"] or "").lower()
                or needle in (r["job"] or {}).get("title", "").lower()]

    def key(r: dict[str, Any]) -> float:
        score = r["combined_score"] if r["combined_score"] is not None else r["match_score"]
        return float(score) if score is not None else -1.0

    rows.sort(key=key, reverse=True)
    for i, r in enumerate(rows, start=1):
        r["rank"] = i
    return rows


@router.get("")
async def list_applications(
    job_id: UUID | None = None,
    stage: str | None = Query(None, description="status value, 'active' or 'interviewing'"),
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    _user: CurrentUser = Depends(require_staff),
) -> dict[str, Any]:
    """Candidates ranked by combined score (resume match until interviews are scored)."""
    rows = _ranked(job_id, stage, q)
    start = (page - 1) * page_size
    return {"items": rows[start:start + page_size], "total": len(rows), "page": page, "page_size": page_size}


def _csv_safe(value: Any) -> Any:
    """Stop spreadsheet apps treating user text as a formula (phone numbers stay intact)."""
    if isinstance(value, str) and value[:1] in ("=", "@", "+", "-") and not value[1:2].isdigit():
        return "'" + value
    return value


@router.get("/export.csv")
async def export_csv(
    job_id: UUID | None = None,
    stage: str | None = None,
    q: str | None = None,
    _user: CurrentUser = Depends(require_staff),
) -> StreamingResponse:
    """Full candidate report: contact details, every score, each round, resume summary and answers."""
    rows = _ranked(job_id, stage, q)
    sb = get_supabase_admin()
    details: dict[str, dict[str, Any]] = {}
    rounds: dict[str, dict[str, dict[str, Any]]] = {}
    profiles: dict[str, dict[str, Any]] = {}
    candidates: dict[str, dict[str, Any]] = {}
    ids = [r["id"] for r in rows]
    for start in range(0, len(ids), 200):
        chunk = ids[start:start + 200]
        for d in sb.table("application").select(
            "id, candidate_id, score_breakdown, explanation, answers, resume_filename, rejection_reason, screening_status"
        ).in_("id", chunk).execute().data:
            details[d["id"]] = d
        for r in sb.table("interview_round").select("application_id, round_type, status, score, passed, scheduled_at").in_(
            "application_id", chunk).neq("status", "Cancelled").execute().data:
            rounds.setdefault(r["application_id"], {})[r["round_type"]] = r
    candidate_ids = list({d["candidate_id"] for d in details.values()})
    for start in range(0, len(candidate_ids), 200):
        for c in sb.table("candidate").select("id, cnic, user_id").in_("id", candidate_ids[start:start + 200]).execute().data:
            candidates[c["id"]] = c
    user_ids = [c["user_id"] for c in candidates.values() if c.get("user_id")]
    for start in range(0, len(user_ids), 200):
        for p in sb.table("profile").select("user_id, headline, location, links").in_("user_id", user_ids[start:start + 200]).execute().data:
            profiles[p["user_id"]] = p

    round_columns: list[str] = []
    for label in ("HR", "Technical", "CEO"):
        round_columns += [f"{label} Round Date", f"{label} Round Score (/10)", f"{label} Round Result"]
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([
        "Rank", "Candidate", "Email", "Phone", "CNIC", "Location", "Headline", "LinkedIn", "GitHub",
        "Job", "Req Code", "Department", "Job Location", "Stage", "Screening Status", "Applied At", "Last Updated",
        "Match Score (%)", "Skills Score", "Experience Score", "Years Score", "Education Score",
        "Interview Average (/10)", "Combined Score (%)", *round_columns,
        "Knockout Failed", "Knockout Note", "Matched Skills", "Missing Skills", "All Resume Skills",
        "Experience", "Education", "Certifications", "AI Explanation", "Rejection Reason", "Screening Answers", "Resume File",
    ])
    for r in rows:
        job = r.get("job") or {}
        d = details.get(r["id"], {})
        breakdown = d.get("score_breakdown") or {}
        parsed = breakdown.get("candidate_profile") or {}
        cand = candidates.get(d.get("candidate_id", ""), {})
        prof = profiles.get(cand.get("user_id") or "", {})
        links = prof.get("links") or {}
        round_cells: list[Any] = []
        for label in ("HR", "Technical", "CEO"):
            rd = rounds.get(r["id"], {}).get(label)
            result = "" if not rd or rd.get("passed") is None else ("Passed" if rd["passed"] else "Below threshold")
            round_cells += [(rd or {}).get("scheduled_at", ""), (rd or {}).get("score", ""), result]
        experience = "; ".join(
            f"{e.get('designation') or 'Role'} at {e.get('company') or 'n/a'} ({e.get('start_date') or '?'} - {e.get('end_date') or '?'})"
            for e in parsed.get("experience") or []
        )
        education = "; ".join(
            " ".join(filter(None, [e.get("degree"), e.get("major"), e.get("college"), e.get("graduation_year")]))
            for e in parsed.get("education") or []
        )
        writer.writerow([_csv_safe(v) for v in [
            r["rank"], r["candidate_name"], r["candidate_email"], r["candidate_phone"], cand.get("cnic"),
            prof.get("location"), prof.get("headline"), links.get("linkedin"), links.get("github"),
            job.get("title"), job.get("req_code"), job.get("department"), job.get("location"),
            r["stage_label"], r["screening_status"], r["applied_at"], r["updated_at"],
            r["match_score"], (breakdown.get("skills") or {}).get("score"), (breakdown.get("experience_context") or {}).get("score"),
            (breakdown.get("years_experience") or {}).get("score"), (breakdown.get("education") or {}).get("score"),
            r["interview_score"], r["combined_score"], *round_cells,
            "Yes" if r["knockout_failed"] else "No", r["knockout_reason"],
            "; ".join(r["matched_skills"]), "; ".join(r["missing_skills"]), "; ".join(parsed.get("skills") or []),
            experience, education, "; ".join(parsed.get("certifications") or []),
            d.get("explanation"), d.get("rejection_reason"),
            "; ".join(f"{k}: {v}" for k, v in (d.get("answers") or {}).items()), d.get("resume_filename"),
        ]])
    # BOM so Excel reads names and non-English text correctly
    return StreamingResponse(iter(["\ufeff" + buffer.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": 'attachment; filename="candidates_report.csv"'})


@router.get("/{application_id}")
async def get_application(application_id: UUID, current_user: CurrentUser = Depends(get_current_user)) -> dict[str, Any]:
    """Full application detail (staff get scores, activity and the candidate profile)."""
    sb = get_supabase_admin()
    application = get_application_or_404(str(application_id))
    ensure_application_access(application, current_user)
    staff = is_staff(current_user)

    candidate = sb.table("candidate").select("*").eq("id", application["candidate_id"]).single().execute().data
    job = get_job_or_404(application["job_id"])
    job.pop("parsed_jd", None)
    rounds = get_rounds(application["id"])
    offer = None
    if application.get("offer_id"):
        rows = sb.table("offer").select("*").eq("id", application["offer_id"]).limit(1).execute().data
        offer = rows[0] if rows else None

    result: dict[str, Any] = {
        **application,
        "stage_label": _STAGE_LABEL.get(application["status"], application["status"]),
        "job": job,
        "candidate": {k: candidate.get(k) for k in ("id", "first_name", "last_name", "email", "phone")},
        "rounds": rounds,
        "next_round": next_schedulable_round(rounds) if application["status"] not in CLOSED_STATUSES else None,
        "round_labels": ROUND_LABEL,
        "offer": offer,
    }
    result.pop("resume_text", None)
    if staff:
        profile = get_profile(candidate["user_id"]) if candidate.get("user_id") else None
        if profile:
            profile.pop("resume_text", None)
        result["profile"] = profile
        result["activity"] = sb.table("activity_log").select("*").eq("application_id", application["id"]).order(
            "created_at", desc=True).limit(30).execute().data
        result["overrides"] = sb.table("score_override").select("*").eq("application_id", application["id"]).order(
            "created_at", desc=True).execute().data
    else:
        # Candidates see their progress, not internal scoring or interviewer notes
        for key in ("score_breakdown", "explanation", "knockout_reason", "interview_score", "combined_score", "match_score"):
            result.pop(key, None)
        result["rounds"] = [{k: r[k] for k in ("id", "round_type", "scheduled_at", "duration_minutes", "status",
                                               "meeting_link", "interviewer_name", "passed")} for r in rounds]
    return result


@router.get("/{application_id}/resume-url")
async def resume_url(application_id: UUID, current_user: CurrentUser = Depends(get_current_user)) -> dict[str, str]:
    application = get_application_or_404(str(application_id))
    ensure_application_access(application, current_user)
    if not application.get("resume_path"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No resume file stored for this application.")
    return {"url": get_signed_url(application["resume_path"], bucket=RESUME_BUCKET),
            "filename": application.get("resume_filename") or "resume"}


@router.patch("/{application_id}/status")
async def update_status(
    application_id: UUID,
    payload: ApplicationStatusUpdate,
    background_tasks: BackgroundTasks,
    response: Response,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    """Manual stage changes (reject, shortlist back to screening, reopen)."""
    application = get_application_or_404(str(application_id))
    new_status = payload.status.value
    if new_status in ("Offered", "Hired"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use 'Create Offer' to send an offer.")
    if new_status in ("HR_Round", "Technical_Round", "CEO_Round"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Schedule the interview round to move to that stage.")
    update: dict[str, Any] = {"status": new_status}
    if new_status == "Rejected":
        update["rejection_reason"] = payload.reason
    tracker = ChangeTracker(f"Moved candidate to {_STAGE_LABEL.get(new_status, new_status)}", current_user)
    tracker.capture("application", application["id"])
    row = get_supabase_admin().table("application").update(update).eq("id", application["id"]).execute().data[0]
    tracker.commit(response)
    log_activity(f"Moved to {_STAGE_LABEL.get(new_status, new_status)}", application_id=application["id"],
                 actor=current_user, details={"from": application["status"], "reason": payload.reason})
    if new_status == "Rejected":
        notify_candidate(background_tasks, application["id"], "application_rejected", "Application update",
                         "Thank you for applying. The team has decided not to move forward at this time.")
    row.pop("resume_text", None)
    return row


@router.post("/{application_id}/rescore")
async def rescore(
    application_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(require_staff),
) -> dict[str, str]:
    application = get_application_or_404(str(application_id))
    get_supabase_admin().table("application").update({"screening_status": "Pending"}).eq("id", application["id"]).execute()
    background_tasks.add_task(screen_application, application["id"])
    log_activity("Re-scoring requested", application_id=application["id"], actor=current_user, category="engine")
    return {"status": "queued"}


@router.post("/{application_id}/override")
async def override_score(
    application_id: UUID,
    payload: ScoreOverride,
    response: Response,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    """Human-in-the-loop correction; feeds the active-learning retrainer."""
    application = get_application_or_404(str(application_id))
    if application.get("match_score") is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This application has not been scored yet.")
    sb = get_supabase_admin()
    original = float(application["match_score"])
    features = scoring_service.raw_features(application.get("score_breakdown") or {})
    tracker = ChangeTracker(f"Overrode match score to {payload.override_score:.0f}%", current_user)
    tracker.capture("application", application["id"])
    override_row = sb.table("score_override").insert({
        "application_id": application["id"], "reviewer_id": str(current_user.user_id),
        "original_score": original, "override_score": payload.override_score,
        "delta": round(payload.override_score - original, 2), "features": features, "reason": payload.reason,
    }).execute().data[0]
    tracker.add("score_override", override_row["id"], None)
    sb.table("application").update({"match_score": payload.override_score}).eq("id", application["id"]).execute()
    updated = recalculate(application["id"])
    tracker.commit(response)
    log_activity(f"Match score overridden {original:.1f}% → {payload.override_score:.1f}%",
                 application_id=application["id"], actor=current_user, category="engine",
                 details={"reason": payload.reason})
    updated.pop("resume_text", None)
    return updated


@router.post("/{application_id}/create-offer", status_code=status.HTTP_201_CREATED)
async def create_offer_for_application(
    application_id: UUID,
    payload: ApplicationOfferCreate,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    """Hand a finalist to the post-hiring Offers module."""
    from .offers import create_offer

    application = get_application_or_404(str(application_id))
    if application["status"] != ApplicationStatus.FINALIST.value:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only finalists (CEO round passed) can receive an offer.")
    job = get_job_or_404(application["job_id"])
    try:
        offer_payload = OfferCreate(
            candidate_id=application["candidate_id"],
            salary=payload.salary,
            joining_date=payload.joining_date,
            expiry_date=payload.expiry_date,
            designation=payload.designation or job["title"],
            department=payload.department or job.get("department") or "General",
        )
    except ValidationError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, exc.errors()[0]["msg"])
    offer = await create_offer(offer_payload, background_tasks, current_user)
    get_supabase_admin().table("application").update({"status": "Offered", "offer_id": offer["id"]}).eq(
        "id", application["id"]).execute()
    get_supabase_admin().table("candidate").update({"status": "Offer Sent"}).eq("id", application["candidate_id"]).execute()
    log_activity("Offer letter sent", application_id=application["id"], actor=current_user,
                 details={"offer_id": offer["id"], "salary": payload.salary})
    from ..services.pipeline import _notify_in_app
    _notify_in_app(application["id"], "You have an offer!",
                   f"Recruito has sent you an offer for {offer_payload.designation}. Review and respond in your portal.")
    return offer
