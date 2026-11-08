"""
Documents API endpoints (HR verification workflow).

Endpoints:
  - GET  /documents?candidate_id=  — list documents for a candidate
  - PATCH /documents/{id}          — HR updates verification status
  - POST  /documents/upload        — generic document upload
"""

from __future__ import annotations

import logging

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile, status

from ..core.auth import RoleChecker, get_current_hr_admin, get_current_user
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..schemas.document import (
    DocumentType,
    DocumentVerificationCreate,
    DocumentVerificationResponse,
    DocumentVerificationUpdate,
    VerificationStatus,
)
from ..services.change_log import ChangeTracker
from ..services.storage import upload_document

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/post-hiring/documents", tags=["Documents"])

_allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])


# ── List documents ─────────────────────────────────────────────────

@router.get("", response_model=list[DocumentVerificationResponse])
async def list_documents(
    candidate_id: UUID | None = None,
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> list[dict]:
    """List documents (all candidates, or one), with the candidate's name for the review queue."""
    sb = get_supabase_admin()
    query = sb.table("document_verification").select("*, candidate:candidate_id(first_name, last_name, email)")
    if candidate_id:
        query = query.eq("candidate_id", str(candidate_id))
    rows = query.order("created_at", desc=True).execute().data
    for row in rows:
        cand = row.pop("candidate", None) or {}
        row["candidate_name"] = f"{cand.get('first_name', '')} {cand.get('last_name', '')}".strip() or None
        row["candidate_email"] = cand.get("email")
    return rows


from datetime import date, timedelta
from fastapi import BackgroundTasks

def _first_user_with_role(sb, role: UserRole) -> str | None:
    """Pick an auth user with the given app_metadata role (task assignee)."""
    try:
        for user in sb.auth.admin.list_users(page=1, per_page=200):
            if (user.app_metadata or {}).get("role") == role.value:
                return user.id
    except Exception:  # noqa: BLE001
        logger.exception("Could not list users to assign onboarding tasks")
    return None


async def _check_and_spawn_onboarding_tasks(candidate_id: str):
    """Once CNIC, Resume and Degree are verified, create the onboarding checklist."""
    sb = get_supabase_admin()
    mandatory = {"CNIC", "Resume", "Degree"}
    docs = sb.table("document_verification").select("document_type, verification_status").eq(
        "candidate_id", candidate_id).execute().data
    verified = {d["document_type"] for d in docs if d["verification_status"] == VerificationStatus.VERIFIED.value}
    if not mandatory.issubset(verified):
        return
    if sb.table("onboarding_task").select("id").eq("candidate_id", candidate_id).limit(1).execute().data:
        return  # already spawned

    hr_id = _first_user_with_role(sb, UserRole.HR_ADMIN)
    it_id = _first_user_with_role(sb, UserRole.IT_ADMIN) or hr_id
    manager_id = _first_user_with_role(sb, UserRole.HIRING_MANAGER) or hr_id
    if not hr_id:
        logger.error("No HR admin account exists; cannot assign onboarding tasks for %s", candidate_id)
        return

    due = (date.today() + timedelta(days=3)).isoformat()
    tasks = [
        ("Setup Email and Accounts", "IT", it_id),
        ("Allocate Laptop and Hardware", "IT", it_id),
        ("HR Orientation and Policies", "HR", hr_id),
        ("Team Introduction and 30-60-90 Plan", "Manager", manager_id),
    ]
    sb.table("onboarding_task").insert([
        {"candidate_id": candidate_id, "assigned_user_id": assignee, "task_name": name,
         "category": category, "due_date": due, "status": "Pending"}
        for name, category, assignee in tasks
    ]).execute()
    sb.table("candidate").update({"status": "Onboarding"}).eq("id", candidate_id).execute()


@router.patch("/{document_id}", response_model=DocumentVerificationResponse)
async def update_document_status(
    document_id: UUID,
    payload: DocumentVerificationUpdate,
    background_tasks: BackgroundTasks,
    response: Response,
    _current_user: CurrentUser = Depends(get_current_hr_admin),
) -> dict:
    """HR Admin updates a document's verification status and remarks.

    Returns the updated document so the frontend can immediately
    reflect the change.
    """
    update_data: dict = {
        "verification_status": payload.verification_status.value,
    }
    if payload.hr_remarks is not None:
        update_data["hr_remarks"] = payload.hr_remarks

    sb = get_supabase_admin()
    tracker = ChangeTracker(f"Marked document {payload.verification_status.value}", _current_user)
    tracker.capture("document_verification", document_id)
    result = (
        sb.table("document_verification")
        .update(update_data)
        .eq("id", str(document_id))
        .execute()
    )

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
        
    doc = result.data[0]
    tracker.commit(response)

    if payload.verification_status == VerificationStatus.VERIFIED:
        background_tasks.add_task(_check_and_spawn_onboarding_tasks, doc["candidate_id"])

    return doc


# ── Upload document ────────────────────────────────────────────────

@router.post("/upload", response_model=DocumentVerificationResponse, status_code=status.HTTP_201_CREATED)
async def upload_document_endpoint(
    candidate_id: UUID,
    document_type: DocumentType,
    file: UploadFile,
    _current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Upload a document and create a Pending verification record."""
    storage_path = await upload_document(file, folder=f"documents/{candidate_id}")

    sb = get_supabase_admin()

    doc_data = {
        "candidate_id": str(candidate_id),
        "document_type": document_type.value,
        "file_url": storage_path,
        "verification_status": VerificationStatus.PENDING.value,
    }

    # Upsert: if a record for this (candidate, doc_type) exists, update it
    result = sb.table("document_verification").upsert(
        doc_data,
        on_conflict="candidate_id,document_type",
    ).execute()

    return result.data[0]
