"""
Account endpoints: candidate self-registration, resume preview, and the
current user's profile.
"""

from __future__ import annotations

import logging
import re
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from ..core.auth import get_current_user, require_candidate
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.ats import ProfileUpdate
from ..schemas.auth import CurrentUser
from ..services import scoring_service
from ..services.ats_common import (
    RESUME_BUCKET,
    get_candidate_for_user,
    get_profile,
    read_resume_upload,
    split_name,
    store_resume,
)
from ..services.storage import get_signed_url

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Auth & Profile"])

# Format check only: EmailStr rejects reserved test domains (e.g. *.test) used for seed accounts.
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")


def _summarise_profile(parsed: dict[str, Any]) -> dict[str, Any]:
    return {
        "name": parsed.get("name"),
        "email": (parsed.get("contact") or {}).get("email"),
        "phone": (parsed.get("contact") or {}).get("phone"),
        "skills": parsed.get("skills", []),
        "experience_count": len(parsed.get("experience") or []),
        "education": [e.get("degree") for e in parsed.get("education") or [] if e.get("degree")],
    }


def _parse_and_store_profile(user_id: str, text: str) -> None:
    """Background task: parse resume text and save structured data to the profile."""
    try:
        parsed = scoring_service.parse_resume(text)
        get_supabase_admin().table("profile").update({
            "parsed_profile": parsed,
            "skills": parsed.get("skills", [])[:60],
        }).eq("user_id", user_id).execute()
    except Exception:  # noqa: BLE001
        logger.exception("Resume parsing failed for user %s", user_id)


@router.post("/resume-preview")
async def resume_preview(file: UploadFile = File(...)) -> dict[str, Any]:
    """Extract and parse a resume without saving it (registration screen preview)."""
    content = await read_resume_upload(file)
    text = await run_in_threadpool(scoring_service.extract_text_from_bytes, content, file.filename or "")
    if not text.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No readable text was found in this file.")
    parsed = await run_in_threadpool(scoring_service.parse_resume, text)
    return {"characters": len(text), **_summarise_profile(parsed)}


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register_candidate(
    background_tasks: BackgroundTasks,
    full_name: str = Form(..., min_length=2, max_length=200),
    email: str = Form(...),
    password: str = Form(..., min_length=8, max_length=72),
    cnic: str | None = Form(None, max_length=20),
    phone: str | None = Form(None, max_length=30),
    resume: UploadFile | None = File(None),
) -> dict[str, Any]:
    """Create a candidate account, profile and ATS candidate record."""
    email = email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a valid email address.")

    content = await read_resume_upload(resume) if resume and resume.filename else None
    sb = get_supabase_admin()

    try:
        created = sb.auth.admin.create_user({
            "email": email,
            "password": password,
            "email_confirm": True,
            "user_metadata": {"full_name": full_name.strip()},
            "app_metadata": {"role": UserRole.CANDIDATE.value},
        })
    except Exception as exc:  # noqa: BLE001
        message = str(exc)
        if "already" in message.lower() or "registered" in message.lower():
            raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists.")
        logger.exception("Supabase user creation failed")
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Could not create account: {message}")

    user_id = created.user.id
    first, last = split_name(full_name)
    profile: dict[str, Any] = {"user_id": user_id, "full_name": full_name.strip(), "cnic": cnic, "phone": phone}
    text = ""
    if content is not None:
        profile["resume_path"] = store_resume(content, resume.filename, user_id, resume.content_type)
        profile["resume_filename"] = resume.filename
        text = await run_in_threadpool(scoring_service.extract_text_from_bytes, content, resume.filename)
        profile["resume_text"] = text

    try:
        sb.table("profile").insert(profile).execute()
        existing = sb.table("candidate").select("id").eq("email", email).limit(1).execute().data
        candidate_row = {
            "first_name": first, "last_name": last, "email": email, "phone": phone,
            "cnic": cnic, "user_id": user_id, "status": "Applicant",
        }
        if existing:  # HR may have created the candidate earlier — link it
            sb.table("candidate").update(candidate_row).eq("id", existing[0]["id"]).execute()
        else:
            sb.table("candidate").insert(candidate_row).execute()
    except Exception as exc:  # noqa: BLE001 — roll back the auth user so the email can be reused
        logger.exception("Profile creation failed; deleting auth user %s", user_id)
        sb.auth.admin.delete_user(user_id)
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, f"Could not create profile: {exc}")

    if text.strip():
        background_tasks.add_task(_parse_and_store_profile, user_id, text)

    return {"user_id": user_id, "email": email, "role": UserRole.CANDIDATE.value}


@router.get("/me")
async def me(current_user: CurrentUser = Depends(get_current_user)) -> dict[str, Any]:
    """Current user, role and linked candidate / employee records."""
    sb = get_supabase_admin()
    profile = get_profile(str(current_user.user_id))
    candidate = get_candidate_for_user(current_user, required=False)
    employee = None
    if candidate:
        rows = sb.table("employee").select("id, employee_id, status, designation, department").eq(
            "candidate_id", candidate["id"]).limit(1).execute().data
        employee = rows[0] if rows else None
    if profile:
        profile.pop("resume_text", None)
    return {
        "user_id": str(current_user.user_id),
        "email": current_user.email,
        "role": current_user.role.value,
        "full_name": (profile or {}).get("full_name") or current_user.full_name,
        "profile": profile,
        "candidate_id": candidate["id"] if candidate else None,
        "employee": employee,
    }


@router.patch("/me/profile")
async def update_profile(
    payload: ProfileUpdate,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict[str, Any]:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No fields provided to update.")
    sb = get_supabase_admin()
    user_id = str(current_user.user_id)
    if get_profile(user_id) is None:
        sb.table("profile").insert({"user_id": user_id, "full_name": changes.get("full_name") or current_user.email}).execute()
    result = sb.table("profile").update(changes).eq("user_id", user_id).execute()

    candidate = get_candidate_for_user(current_user, required=False)
    if candidate:
        sync: dict[str, Any] = {k: changes[k] for k in ("phone", "cnic") if k in changes}
        if "full_name" in changes:
            sync["first_name"], sync["last_name"] = split_name(changes["full_name"])
        if sync:
            sb.table("candidate").update(sync).eq("id", candidate["id"]).execute()
    row = result.data[0]
    row.pop("resume_text", None)
    return row


@router.post("/me/resume")
async def replace_resume(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: CurrentUser = Depends(require_candidate),
) -> dict[str, Any]:
    """Upload a new default resume for future applications."""
    content = await read_resume_upload(file)
    user_id = str(current_user.user_id)
    text = await run_in_threadpool(scoring_service.extract_text_from_bytes, content, file.filename or "")
    if not text.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No readable text was found in this file.")
    path = store_resume(content, file.filename or "resume.pdf", user_id, file.content_type)
    get_supabase_admin().table("profile").update({
        "resume_path": path, "resume_filename": file.filename, "resume_text": text,
    }).eq("user_id", user_id).execute()
    background_tasks.add_task(_parse_and_store_profile, user_id, text)
    return {"resume_filename": file.filename, "characters": len(text)}


@router.get("/me/resume-url")
async def my_resume_url(current_user: CurrentUser = Depends(get_current_user)) -> dict[str, str]:
    profile = get_profile(str(current_user.user_id))
    if not profile or not profile.get("resume_path"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No resume uploaded yet.")
    return {"url": get_signed_url(profile["resume_path"], bucket=RESUME_BUCKET)}
