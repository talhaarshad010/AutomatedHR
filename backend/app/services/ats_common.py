"""Shared lookups and access checks for the ATS routers."""

from __future__ import annotations

import os
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from .scoring_service import ALLOWED_RESUME_EXTENSIONS

STAFF_ROLES = {UserRole.HR_ADMIN, UserRole.HIRING_MANAGER, UserRole.IT_ADMIN}
RESUME_BUCKET = "resumes"
MAX_RESUME_BYTES = 10 * 1024 * 1024


def is_staff(user: CurrentUser) -> bool:
    return user.role in STAFF_ROLES


def get_candidate_for_user(user: CurrentUser, required: bool = True) -> dict[str, Any] | None:
    rows = get_supabase_admin().table("candidate").select("*").eq("user_id", str(user.user_id)).limit(1).execute().data
    if not rows and required:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No candidate profile is linked to this account.")
    return rows[0] if rows else None


def get_profile(user_id: str) -> dict[str, Any] | None:
    rows = get_supabase_admin().table("profile").select("*").eq("user_id", user_id).limit(1).execute().data
    return rows[0] if rows else None


def get_job_or_404(job_id: str) -> dict[str, Any]:
    rows = get_supabase_admin().table("job_posting").select("*").eq("id", job_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job posting not found.")
    return rows[0]


def get_application_or_404(application_id: str) -> dict[str, Any]:
    rows = get_supabase_admin().table("application").select("*").eq("id", application_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found.")
    return rows[0]


def ensure_application_access(application: dict[str, Any], user: CurrentUser) -> None:
    """Staff can see every application; candidates only their own."""
    if is_staff(user):
        return
    candidate = get_candidate_for_user(user, required=False)
    if not candidate or candidate["id"] != application["candidate_id"]:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found.")


async def read_resume_upload(file: UploadFile) -> bytes:
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_RESUME_EXTENSIONS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Unsupported file type '{ext or 'unknown'}'. Upload a PDF, DOCX, TXT or image.",
        )
    content = await file.read()
    if not content:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The uploaded file is empty.")
    if len(content) > MAX_RESUME_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Resume must be 10 MB or smaller.")
    return content


def store_resume(content: bytes, filename: str, owner: str, content_type: str | None) -> str:
    ext = os.path.splitext(filename or "")[1].lower() or ".pdf"
    path = f"{owner}/{uuid4().hex}{ext}"
    get_supabase_admin().storage.from_(RESUME_BUCKET).upload(
        path=path, file=content, file_options={"content-type": content_type or "application/octet-stream"},
    )
    return path


def split_name(full_name: str) -> tuple[str, str]:
    parts = full_name.strip().split()
    if not parts:
        return "", ""
    return parts[0], " ".join(parts[1:]) or "-"


def assert_candidate_access(user: CurrentUser, candidate_id: str) -> None:
    """Staff may act on any candidate; others only on their own linked record."""
    if is_staff(user):
        return
    own = get_candidate_for_user(user, required=False)
    if not own or own["id"] != str(candidate_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Candidate not found.")


def employee_id_for_user(user: CurrentUser) -> str | None:
    own = get_candidate_for_user(user, required=False)
    if not own:
        return None
    rows = get_supabase_admin().table("employee").select("id").eq("candidate_id", own["id"]).limit(1).execute().data
    return rows[0]["id"] if rows else None


def assert_employee_access(user: CurrentUser, employee_id: str) -> None:
    """Staff may act on any employee; employees only on themselves."""
    if is_staff(user):
        return
    if employee_id_for_user(user) != str(employee_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Employee not found.")


_PAY_FIELDS = ("basic_salary", "allowances", "bank_name", "bank_account_title", "bank_account_number", "tax_number")


def redact_pay(employee: dict[str, Any], user: CurrentUser) -> None:
    """Salary and bank details are visible to HR Admins and the employee themselves only."""
    if user.role in (UserRole.HR_ADMIN, UserRole.EMPLOYEE):
        return
    for field in _PAY_FIELDS:
        employee.pop(field, None)
