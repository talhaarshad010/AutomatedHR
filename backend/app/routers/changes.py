"""Change history and undo for HR actions."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from ..core.auth import require_staff
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..services.change_log import undo_change

router = APIRouter(prefix="/changes", tags=["Change History"])


@router.get("")
async def list_changes(
    limit: int = Query(50, ge=1, le=200),
    _user: CurrentUser = Depends(require_staff),
) -> list[dict[str, Any]]:
    rows = get_supabase_admin().table("change_log").select("id, label, actor_name, undone_at, undone_by, created_at").order(
        "created_at", desc=True).limit(limit).execute().data
    return rows


@router.post("/{change_id}/undo")
def undo(change_id: UUID, force: bool = False, current_user: CurrentUser = Depends(require_staff)) -> dict[str, Any]:
    row = undo_change(str(change_id), current_user, force)
    return {"id": row["id"], "label": row["label"], "undone_at": row["undone_at"]}
