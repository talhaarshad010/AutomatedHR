"""
Offers API endpoints.

Implements the full offer lifecycle:
1. Create offer → generate PDF → upload → save record
2. Dispatch email via BackgroundTasks (decoupled from DB transaction)
3. Resend failed emails without duplicating the offer
4. Generate fresh signed URLs on demand
"""

from __future__ import annotations

import logging
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status

from ..core.auth import RoleChecker, get_current_user
from ..core.config import settings
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..schemas.offer import (
    EmailDeliveryStatus,
    OfferCreate,
    OfferResponse,
    OfferStatus,
    OfferStatusUpdate,
)
from ..services.email_service import send_notification_email
from ..services.pdf_generator import generate_offer_letter
from ..services.storage import get_signed_url

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/post-hiring/offers", tags=["Offers"])

_allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])


# ── Helpers ────────────────────────────────────────────────────────

def _dispatch_offer_email(
    offer_id: str,
    to_email: str,
    candidate_name: str,
    designation: str,
    department: str,
) -> None:
    """Send the offer email and update the delivery status."""
    sb = get_supabase_admin()
    try:
        send_notification_email(
            to_email=to_email,
            subject=f"Recruito — Your Offer Letter for {designation}",
            template_name="offer_received",
            context={
                "candidate_name": candidate_name,
                "designation": designation,
                "department": department,
                "portal_url": f"{settings.frontend_url}/post-hiring/pre-boarding",
            },
        )
        sb.table("offer").update(
            {"email_delivery_status": EmailDeliveryStatus.SENT.value}
        ).eq("id", offer_id).execute()
    except Exception:
        logger.exception("Failed to send offer email for offer %s", offer_id)
        sb.table("offer").update(
            {"email_delivery_status": EmailDeliveryStatus.FAILED.value}
        ).eq("id", offer_id).execute()


# ── List offers ────────────────────────────────────────────────────

@router.get("", response_model=list[OfferResponse])
async def list_offers(
    status_filter: OfferStatus | None = None,
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> list[dict]:
    """List all offers, optionally filtered by status."""
    sb = get_supabase_admin()
    query = sb.table("offer").select("*").order("created_at", desc=True)

    if status_filter:
        query = query.eq("status", status_filter.value)

    result = query.execute()
    return result.data


# ── Create offer ───────────────────────────────────────────────────

@router.post("", response_model=OfferResponse, status_code=status.HTTP_201_CREATED)
async def create_offer(
    payload: OfferCreate,
    background_tasks: BackgroundTasks,
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> dict:
    """Create a new offer for a candidate.

    Workflow
    --------
    1. Validate candidate exists.
    2. Generate PDF offer letter → upload to Storage.
    3. Insert offer record with ``storage_path``.
    4. Dispatch email via ``BackgroundTasks`` (non-blocking).
    """
    sb = get_supabase_admin()

    # 1. Validate candidate
    cand_result = sb.table("candidate").select("*").eq("id", str(payload.candidate_id)).single().execute()
    candidate = cand_result.data
    if not candidate:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Candidate not found.",
        )

    candidate_name = f"{candidate['first_name']} {candidate['last_name']}"

    # 2. Generate PDF
    try:
        storage_path = await generate_offer_letter(
            candidate_name=candidate_name,
            designation=payload.designation,
            department=payload.department,
            salary=payload.salary,
            joining_date=payload.joining_date,
            expiry_date=payload.expiry_date,
        )
    except Exception as exc:
        logger.exception("PDF generation failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate offer letter PDF: {exc}",
        )

    # 3. Insert offer record
    offer_data = {
        "candidate_id": str(payload.candidate_id),
        "salary": float(payload.salary),
        "joining_date": payload.joining_date.isoformat(),
        "expiry_date": payload.expiry_date.isoformat(),
        "designation": payload.designation,
        "department": payload.department,
        "storage_path": storage_path,
        "status": OfferStatus.SENT.value,
        "email_delivery_status": EmailDeliveryStatus.PENDING.value,
    }
    insert_result = sb.table("offer").insert(offer_data).execute()
    offer = insert_result.data[0]

    # 4. Dispatch email (non-blocking)
    background_tasks.add_task(
        _dispatch_offer_email,
        offer_id=offer["id"],
        to_email=candidate["email"],
        candidate_name=candidate_name,
        designation=payload.designation,
        department=payload.department,
    )

    return offer


# ── Resend email ───────────────────────────────────────────────────

@router.post("/{offer_id}/resend-email", response_model=OfferResponse)
async def resend_offer_email(
    offer_id: UUID,
    background_tasks: BackgroundTasks,
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> dict:
    """Retry email delivery for an existing offer without creating a duplicate."""
    sb = get_supabase_admin()

    offer_result = sb.table("offer").select("*").eq("id", str(offer_id)).single().execute()
    offer = offer_result.data
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found.")

    cand_result = sb.table("candidate").select("*").eq("id", offer["candidate_id"]).single().execute()
    candidate = cand_result.data

    # Reset status to Pending
    sb.table("offer").update(
        {"email_delivery_status": EmailDeliveryStatus.PENDING.value}
    ).eq("id", str(offer_id)).execute()

    candidate_name = f"{candidate['first_name']} {candidate['last_name']}"
    background_tasks.add_task(
        _dispatch_offer_email,
        offer_id=str(offer_id),
        to_email=candidate["email"],
        candidate_name=candidate_name,
        designation=offer["designation"],
        department=offer["department"],
    )

    # Return updated offer
    updated = sb.table("offer").select("*").eq("id", str(offer_id)).single().execute()
    return updated.data


# ── Get offer PDF (signed URL) ─────────────────────────────────────

@router.get("/{offer_id}/pdf")
async def get_offer_pdf_url(
    offer_id: UUID,
    _current_user: CurrentUser = Depends(get_current_user),
) -> dict[str, str]:
    """Generate a fresh signed URL for the offer letter PDF."""
    sb = get_supabase_admin()

    offer_result = sb.table("offer").select("storage_path").eq("id", str(offer_id)).single().execute()
    offer = offer_result.data
    if not offer or not offer.get("storage_path"):
        raise HTTPException(status_code=404, detail="Offer PDF not found.")

    signed_url = get_signed_url(offer["storage_path"])
    return {"signed_url": signed_url}


# ── Update offer status ───────────────────────────────────────────

@router.patch("/{offer_id}/status", response_model=OfferResponse)
async def update_offer_status(
    offer_id: UUID,
    payload: OfferStatusUpdate,
    _current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Update an offer's status (e.g. Accept / Reject)."""
    sb = get_supabase_admin()

    result = sb.table("offer").update(
        {"status": payload.status.value}
    ).eq("id", str(offer_id)).execute()

    if not result.data:
        raise HTTPException(status_code=404, detail="Offer not found.")

    return result.data[0]
