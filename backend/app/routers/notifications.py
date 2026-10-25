"""The signed-in user's in-app notifications."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from ..core.auth import get_current_user
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
async def list_notifications(
    unread_only: bool = False,
    limit: int = Query(50, ge=1, le=200),
    current_user: CurrentUser = Depends(get_current_user),
) -> dict[str, Any]:
    sb = get_supabase_admin()
    query = sb.table("notification").select("*").eq("recipient_user_id", str(current_user.user_id))
    if unread_only:
        query = query.eq("is_read", False)
    items = query.order("created_at", desc=True).limit(limit).execute().data
    unread = sb.table("notification").select("id", count="exact").eq(
        "recipient_user_id", str(current_user.user_id)).eq("is_read", False).execute().count or 0
    return {"items": items, "unread": unread}


@router.post("/{notification_id}/read")
async def mark_read(notification_id: UUID, current_user: CurrentUser = Depends(get_current_user)) -> dict[str, Any]:
    rows = get_supabase_admin().table("notification").update(
        {"is_read": True, "read_at": datetime.now(timezone.utc).isoformat()}
    ).eq("id", str(notification_id)).eq("recipient_user_id", str(current_user.user_id)).execute().data
    if not rows:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return rows[0]


@router.post("/read-all")
async def mark_all_read(current_user: CurrentUser = Depends(get_current_user)) -> dict[str, int]:
    rows = get_supabase_admin().table("notification").update(
        {"is_read": True, "read_at": datetime.now(timezone.utc).isoformat()}
    ).eq("recipient_user_id", str(current_user.user_id)).eq("is_read", False).execute().data
    return {"updated": len(rows)}
