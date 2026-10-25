"""
Supabase Webhooks router for automated workflows.

Endpoints:
  - POST /webhooks/offer-accepted  — Triggered by Supabase DB webhook when offer.status = 'Accepted'
"""

import hmac
import hashlib
import logging
from typing import Any

from fastapi import APIRouter, Header, HTTPException, Request, status, BackgroundTasks

from ..core.config import settings
from ..core.supabase_client import get_supabase_admin
from ..services.email_service import send_notification_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/webhooks", tags=["Webhooks"])


def verify_signature(payload: bytes, signature_header: str) -> bool:
    """Verify the Supabase webhook signature."""
    if not signature_header:
        return False
    try:
        # Supabase signature is usually just the signature itself or t=...,v1=... depending on setup
        # For simplicity, assuming the header is just the signature, or handle standard parsing
        mac = hmac.new(
            settings.supabase_webhook_secret.encode("utf-8"),
            msg=payload,
            digestmod=hashlib.sha256,
        )
        expected = mac.hexdigest()
        
        # If it's a Stripe-like signature `t=123,v1=abc`, we'd parse it. 
        # But Supabase typically passes the raw hex or we can just check if expected is in header.
        return hmac.compare_digest(expected, signature_header)
    except Exception as e:
        logger.error(f"Signature verification failed: {e}")
        return False

def _dispatch_preboarding_email(
    to_email: str,
    candidate_name: str,
    designation: str,
) -> None:
    """Send the pre-boarding portal link to the candidate."""
    try:
        send_notification_email(
            to_email=to_email,
            subject=f"Welcome to Recruito! Your Next Steps for {designation}",
            template_name="preboarding_welcome", # Assume a template exists or will fallback
            context={
                "candidate_name": candidate_name,
                "designation": designation,
                "portal_url": f"{settings.frontend_url}/post-hiring/pre-boarding",
            },
        )
    except Exception:
        logger.exception("Failed to send pre-boarding email")


@router.post("/offer-accepted")
async def offer_accepted_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    x_supabase_signature: str = Header(None)
) -> dict[str, Any]:
    """
    Webhook triggered when an offer status changes to 'Accepted'.
    1. Validates Supabase signature.
    2. Updates Candidate status to 'Documents Pending'.
    3. Emails candidate with link to Pre-Boarding portal.
    """
    payload = await request.body()
    
    # In development with mock secret, we might bypass or strictly enforce. Let's strictly enforce if provided.
    # Note: In real app, make sure to configure Supabase to send `x-supabase-signature` header.
    if settings.supabase_webhook_secret != "mock-secret-for-development":
        if not verify_signature(payload, x_supabase_signature):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid signature")

    data = await request.json()
    
    # Supabase webhooks payload structure:
    # { "type": "UPDATE", "table": "offer", "record": { ... }, "old_record": { ... } }
    record = data.get("record", {})
    offer_status = record.get("status")
    candidate_id = record.get("candidate_id")
    designation = record.get("designation")
    
    # Only process if status is Accepted (in case trigger is misconfigured)
    if offer_status != "Accepted":
        return {"message": "Ignored, status not Accepted"}
        
    sb = get_supabase_admin()
    
    # Get candidate info
    cand_result = sb.table("candidate").select("*").eq("id", candidate_id).single().execute()
    candidate = cand_result.data
    if not candidate:
        logger.error(f"Candidate not found for offer accepted webhook: {candidate_id}")
        return {"message": "Candidate not found"}

    # Update candidate status
    sb.table("candidate").update(
        {"status": "Documents Pending"}
    ).eq("id", candidate_id).execute()

    candidate_name = f"{candidate['first_name']} {candidate['last_name']}"
    
    # Trigger email
    background_tasks.add_task(
        _dispatch_preboarding_email,
        to_email=candidate["email"],
        candidate_name=candidate_name,
        designation=designation,
    )

    return {"status": "success", "message": "Processed offer acceptance workflow"}
