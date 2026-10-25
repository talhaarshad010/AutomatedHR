"""
Candidate Pre-Boarding self-service API.

Endpoints:
  - GET  /pre-boarding/{candidate_id}         — view offer + doc status
  - POST /pre-boarding/{candidate_id}/upload   — upload documents
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status

from ..core.auth import get_current_user
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..schemas.document import (
    DocumentType,
    DocumentVerificationResponse,
    VerificationStatus,
)
from ..services.storage import get_signed_url, upload_document

router = APIRouter(prefix="/post-hiring/pre-boarding", tags=["Pre-Boarding"])


# ── Security helper ────────────────────────────────────────────────

def _assert_own_profile(current_user: CurrentUser, candidate_id: UUID) -> None:
    """Ensure the authenticated user is this candidate (or HR staff).

    Candidates must never access another candidate's data.
    """
    from ..services.ats_common import assert_candidate_access

    assert_candidate_access(current_user, str(candidate_id))


# ── Get pre-boarding status ────────────────────────────────────────

@router.get("/{candidate_id}")
async def get_preboarding_status(
    candidate_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Return the candidate's offer status and document statuses."""
    _assert_own_profile(current_user, candidate_id)

    sb = get_supabase_admin()

    # Fetch latest offer
    offer_result = (
        sb.table("offer")
        .select("*")
        .eq("candidate_id", str(candidate_id))
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    offer = offer_result.data[0] if offer_result.data else None

    # Generate signed URL for the offer PDF (if exists)
    offer_pdf_url = None
    if offer and offer.get("storage_path"):
        offer_pdf_url = get_signed_url(offer["storage_path"])

    # Fetch documents
    docs_result = (
        sb.table("document_verification")
        .select("*")
        .eq("candidate_id", str(candidate_id))
        .execute()
    )

    return {
        "candidate_id": str(candidate_id),
        "offer": offer,
        "offer_pdf_url": offer_pdf_url,
        "documents": docs_result.data,
    }


# ── Upload document ────────────────────────────────────────────────

@router.post(
    "/{candidate_id}/upload",
    response_model=DocumentVerificationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_preboarding_document(
    candidate_id: UUID,
    document_type: DocumentType,
    file: UploadFile,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Allow a candidate to upload a document (CNIC / Degree / etc.).

    Automatically creates a 'Pending' verification record for HR.
    """
    _assert_own_profile(current_user, candidate_id)

    storage_path = await upload_document(file, folder=f"documents/{candidate_id}")

    sb = get_supabase_admin()
    doc_data = {
        "candidate_id": str(candidate_id),
        "document_type": document_type.value,
        "file_url": storage_path,
        "verification_status": VerificationStatus.PENDING.value,
    }

    result = sb.table("document_verification").upsert(
        doc_data,
        on_conflict="candidate_id,document_type",
    ).execute()

    return result.data[0]
