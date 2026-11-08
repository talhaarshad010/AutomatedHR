"""HR editing of employee records and AI auto-fill from uploaded documents."""

from __future__ import annotations

import logging
import mimetypes
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status

from ..core.auth import get_current_hr_admin, require_recruiter
from ..core.supabase_client import get_supabase_admin
from ..schemas.ats import EmployeeDetailsUpdate
from ..schemas.auth import CurrentUser
from ..services import gemini, scoring_service
from ..services.ats_common import get_profile
from ..services.change_log import ChangeTracker
from ..services.storage import BUCKET_NAME

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/post-hiring/employees", tags=["Employees"])

CANDIDATE_FIELDS = {"first_name", "last_name", "email", "phone", "cnic"}

FIELD_LABELS = {
    "first_name": "First name", "last_name": "Last name", "cnic": "CNIC", "date_of_birth": "Date of birth",
    "gender": "Gender", "marital_status": "Marital status", "nationality": "Nationality", "blood_group": "Blood group",
    "phone": "Phone", "personal_email": "Personal email", "address": "Address", "city": "City",
    "highest_qualification": "Highest qualification", "bank_name": "Bank", "bank_account_title": "Account title",
    "bank_account_number": "Account number / IBAN", "tax_number": "Tax number (NTN)",
}
_INLINE_MIME = {"application/pdf", "image/png", "image/jpeg", "image/webp"}
_MAX_DOC_BYTES = 12 * 1024 * 1024


def _get_employee(employee_id: str) -> dict[str, Any]:
    rows = get_supabase_admin().table("employee").select("*, candidate(*)").eq("id", employee_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Employee not found.")
    return rows[0]


@router.patch("/{employee_id}")
def update_employee(
    employee_id: UUID,
    payload: EmployeeDetailsUpdate,
    response: Response,
    current_user: CurrentUser = Depends(get_current_hr_admin),
) -> dict[str, Any]:
    employee = _get_employee(str(employee_id))
    candidate = employee["candidate"]
    changes = payload.model_dump(mode="json", exclude_unset=True)
    if not changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No fields provided to update.")

    sb = get_supabase_admin()
    candidate_changes = {k: v for k, v in changes.items() if k in CANDIDATE_FIELDS}
    employee_changes = {k: v for k, v in changes.items() if k not in CANDIDATE_FIELDS}
    if candidate_changes.get("first_name", "x") is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "First name cannot be empty.")
    if "last_name" in candidate_changes and candidate_changes["last_name"] is None:
        candidate_changes["last_name"] = "-"
    if "email" in candidate_changes and candidate_changes["email"] is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Email cannot be empty.")
    for required in ("employee_id", "department", "designation", "joining_date", "employment_type", "status"):
        if required in employee_changes and employee_changes[required] is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{required.replace('_', ' ').capitalize()} cannot be empty.")
    if "allowances" in employee_changes and employee_changes["allowances"] is None:
        employee_changes["allowances"] = 0

    new_code = employee_changes.get("employee_id")
    if new_code and new_code != employee["employee_id"]:
        if sb.table("employee").select("id").eq("employee_id", new_code).limit(1).execute().data:
            raise HTTPException(status.HTTP_409_CONFLICT, f"Employee ID {new_code} is already in use.")

    name = f"{candidate['first_name']} {candidate['last_name']}".strip()
    tracker = ChangeTracker(f"Edited employee {employee['employee_id']}: {name}", current_user)
    if employee_changes:
        tracker.capture("employee", employee["id"])
        sb.table("employee").update(employee_changes).eq("id", employee["id"]).execute()
    if candidate_changes:
        tracker.capture("candidate", candidate["id"])
        sb.table("candidate").update(candidate_changes).eq("id", candidate["id"]).execute()
        new_email = candidate_changes.get("email")
        if new_email and new_email != candidate["email"] and candidate.get("user_id"):
            try:
                sb.auth.admin.update_user_by_id(candidate["user_id"], {"email": new_email, "email_confirm": True})
            except Exception:  # noqa: BLE001 — record is updated; login email can be fixed separately
                logger.exception("Could not update login email for %s", employee["id"])
    tracker.commit(response)

    updated = _get_employee(str(employee_id))
    return {"employee": updated, "candidate": updated.get("candidate")}


@router.post("/{employee_id}/autofill")
def autofill_from_documents(employee_id: UUID, _user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    """Read the employee's documents and resume with AI and suggest profile values.

    Nothing is saved here: HR reviews the suggestions and applies the ones they accept.
    """
    employee = _get_employee(str(employee_id))
    candidate = employee["candidate"]
    sb = get_supabase_admin()
    docs = sb.table("document_verification").select("document_type, file_url").eq("candidate_id", candidate["id"]).execute().data

    files: list[tuple[bytes, str]] = []
    extra_text: list[str] = []
    sources: list[str] = []
    for doc in docs:
        try:
            data = sb.storage.from_(BUCKET_NAME).download(doc["file_url"])
        except Exception:  # noqa: BLE001
            logger.warning("Could not download %s", doc["file_url"])
            continue
        if len(data) > _MAX_DOC_BYTES:
            continue
        mime = mimetypes.guess_type(doc["file_url"])[0] or ""
        if mime in _INLINE_MIME:
            files.append((data, mime))
        else:
            text = scoring_service.extract_text_from_bytes(data, doc["file_url"])
            if text:
                extra_text.append(text)
        sources.append(doc["document_type"])

    profile = get_profile(candidate["user_id"]) if candidate.get("user_id") else None
    resume_text = (profile or {}).get("resume_text") or ""
    if resume_text:
        sources.append("Resume on profile")
    if not files and not extra_text and not resume_text:
        raise HTTPException(status.HTTP_409_CONFLICT, "This employee has no documents or resume to read yet.")

    try:
        extracted = gemini.extract_profile(files, "\n\n".join([resume_text, *extra_text]))
    except gemini.GeminiUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))

    suggestions = []
    for field, label in FIELD_LABELS.items():
        value = extracted.get(field)
        if value in (None, ""):
            continue
        current = candidate.get(field) if field in CANDIDATE_FIELDS else employee.get(field)
        if str(current or "").strip().lower() != str(value).strip().lower():
            suggestions.append({"field": field, "label": label, "current": current, "suggested": value})
    return {"suggestions": suggestions, "sources": sources}
