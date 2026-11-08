"""Email centre: editable templates, drafts awaiting review, sent mail and AI drafting."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..core.auth import require_recruiter
from ..core.config import settings
from ..core.supabase_client import get_supabase_admin
from ..schemas.ats import AiEmailRequest, EmailDraftCreate, EmailDraftUpdate, EmailTemplateUpdate
from ..schemas.auth import CurrentUser
from ..services import email_center, gemini

router = APIRouter(prefix="/emails", tags=["Email Centre"])


def _get_outbox(email_id: str) -> dict[str, Any]:
    rows = get_supabase_admin().table("email_outbox").select("*").eq("id", email_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Email not found.")
    return rows[0]


@router.get("/status")
async def email_status(_user: CurrentUser = Depends(require_recruiter)) -> dict[str, bool]:
    return {"smtp_configured": settings.smtp_configured, "ai_configured": gemini.is_configured()}


@router.get("/templates")
async def list_templates(_user: CurrentUser = Depends(require_recruiter)) -> list[dict[str, Any]]:
    return get_supabase_admin().table("email_template").select("*").order("name").execute().data


@router.patch("/templates/{key}")
async def update_template(key: str, payload: EmailTemplateUpdate, _user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No fields provided to update.")
    rows = get_supabase_admin().table("email_template").update(changes).eq("key", key).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Template not found.")
    return rows[0]


@router.get("/outbox")
async def list_outbox(
    status_filter: str | None = Query(None, alias="status"),
    limit: int = Query(100, ge=1, le=300),
    _user: CurrentUser = Depends(require_recruiter),
) -> list[dict[str, Any]]:
    query = get_supabase_admin().table("email_outbox").select("*").order("created_at", desc=True).limit(limit)
    if status_filter == "sent":
        query = query.in_("status", ["Sent", "Undelivered", "Failed"])
    elif status_filter:
        query = query.eq("status", status_filter)
    return query.execute().data


@router.post("/outbox", status_code=status.HTTP_201_CREATED)
async def create_draft(payload: EmailDraftCreate, _user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    return get_supabase_admin().table("email_outbox").insert(payload.model_dump()).execute().data[0]


@router.post("/ai-draft", status_code=status.HTTP_201_CREATED)
def ai_draft(payload: AiEmailRequest, _user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    """Have AI write a personalised email to an employee and save it as a draft."""
    sb = get_supabase_admin()
    rows = sb.table("employee").select("*, candidate(first_name, last_name, email)").eq("id", str(payload.employee_id)).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Employee not found.")
    emp = rows[0]
    cand = emp["candidate"]
    name = f"{cand['first_name']} {cand['last_name']}".strip()
    facts = {"name": name, "designation": emp["designation"], "department": emp["department"],
             "employee_id": emp["employee_id"], "joining_date": emp["joining_date"], "employment_status": emp["status"]}
    try:
        drafted = gemini.compose_email(payload.purpose, facts)
    except gemini.GeminiUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))
    return sb.table("email_outbox").insert({
        "recipient_email": cand["email"], "recipient_name": name, "subject": drafted["subject"][:255], "body": drafted["body"],
        "ai_generated": True, "related_type": "employee", "related_id": emp["id"],
    }).execute().data[0]


@router.patch("/outbox/{email_id}")
async def update_draft(email_id: UUID, payload: EmailDraftUpdate, _user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    row = _get_outbox(str(email_id))
    if row["status"] != "Draft":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only drafts can be edited.")
    changes = payload.model_dump(exclude_unset=True)
    return get_supabase_admin().table("email_outbox").update(changes).eq("id", row["id"]).execute().data[0]


@router.post("/outbox/{email_id}/send")
def send_draft(email_id: UUID, _user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    row = _get_outbox(str(email_id))
    if row["status"] == "Sent":
        raise HTTPException(status.HTTP_409_CONFLICT, "This email has already been sent.")
    return email_center.deliver(row)


@router.post("/outbox/{email_id}/discard")
async def discard_draft(email_id: UUID, _user: CurrentUser = Depends(require_recruiter)) -> dict[str, Any]:
    row = _get_outbox(str(email_id))
    return get_supabase_admin().table("email_outbox").update({"status": "Discarded"}).eq("id", row["id"]).execute().data[0]
