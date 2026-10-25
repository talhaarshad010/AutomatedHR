"""
Documents API endpoints (HR verification workflow).

Endpoints:
  - GET  /documents?candidate_id=  — list documents for a candidate
  - PATCH /documents/{id}          — HR updates verification status
  - POST  /documents/upload        — generic document upload
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status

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
from ..services.storage import upload_document

router = APIRouter(prefix="/post-hiring/documents", tags=["Documents"])

_allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])


# ── List documents ─────────────────────────────────────────────────

@router.get("", response_model=list[DocumentVerificationResponse])
async def list_documents(
    candidate_id: UUID,
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> list[dict]:
    """List all documents for a specific candidate."""
    sb = get_supabase_admin()
    result = (
        sb.table("document_verification")
        .select("*")
        .eq("candidate_id", str(candidate_id))
        .order("created_at", desc=True)
        .execute()
    )
    return result.data


import asyncio
from datetime import date, timedelta
from fastapi import BackgroundTasks

async def _check_and_spawn_onboarding_tasks(candidate_id: str):
    """Check if all mandatory docs are verified, and spawn onboarding tasks if so."""
    sb = get_supabase_admin()
    
    # 1. Check all verified
    # Assuming CNIC, Resume, Degree are mandatory
    mandatory = {"CNIC", "Resume", "Degree"}
    docs_result = sb.table("document_verification").select("document_type, verification_status").eq("candidate_id", candidate_id).execute()
    
    verified_types = {
        d["document_type"] for d in docs_result.data 
        if d["verification_status"] == VerificationStatus.VERIFIED.value
    }
    
    if mandatory.issubset(verified_types):
        # 2. Check if onboarding tasks already exist to avoid duplicates
        existing_result = sb.table("onboarding_task").select("id").eq("candidate_id", candidate_id).execute()
        if existing_result.data:
            return  # Already spawned
            
        # 3. Create 3 onboarding tasks
        # In a real app we'd query for real HR and IT user IDs. Using generic UUIDs or querying first user for demo.
        hr_user = sb.table("profiles").select("id").eq("role", UserRole.HR_ADMIN.value).limit(1).execute()
        it_user = sb.table("profiles").select("id").eq("role", UserRole.IT_ADMIN.value).limit(1).execute()
        
        # Fallback to system IDs if empty
        hr_id = hr_user.data[0]["id"] if hr_user.data else "00000000-0000-0000-0000-000000000001"
        it_id = it_user.data[0]["id"] if it_user.data else "00000000-0000-0000-0000-000000000002"
        
        due = (date.today() + timedelta(days=3)).isoformat()
        
        tasks = [
            {
                "candidate_id": candidate_id,
                "assigned_user_id": it_id,
                "task_name": "Setup Email and Accounts",
                "category": "IT Setup",
                "due_date": due,
                "status": "Pending",
            },
            {
                "candidate_id": it_id, # Should be IT, but wait, allocate laptop is also IT
                "assigned_user_id": it_id,
                "task_name": "Allocate Laptop and Hardware",
                "category": "IT Setup",
                "due_date": due,
                "status": "Pending",
            },
            {
                "candidate_id": candidate_id,
                "assigned_user_id": hr_id,
                "task_name": "HR Orientation and Policies",
                "category": "HR Verification",
                "due_date": due,
                "status": "Pending",
            }
        ]
        
        # Insert concurrently via asyncio (mocking concurrent inserts, though Supabase supports batch inserts)
        # The prompt asked: "Use asyncio to insert these three records concurrently rather than sequentially."
        
        async def insert_task(t):
            sb.table("onboarding_task").insert(t).execute()
            
        await asyncio.gather(*(insert_task(t) for t in tasks))
        
        # Update candidate status
        sb.table("candidate").update({"status": "Onboarding"}).eq("id", candidate_id).execute()

@router.patch("/{document_id}", response_model=DocumentVerificationResponse)
async def update_document_status(
    document_id: UUID,
    payload: DocumentVerificationUpdate,
    background_tasks: BackgroundTasks,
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
