"""Append-only activity feed for applications and the AI engine."""

from __future__ import annotations

import logging
from typing import Any

from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser

logger = logging.getLogger(__name__)


def log_activity(
    event: str,
    *,
    application_id: str | None = None,
    actor: CurrentUser | None = None,
    actor_name: str | None = None,
    category: str = "pipeline",
    details: dict[str, Any] | None = None,
) -> None:
    """Record an event. Never raises — the feed must not break the main action."""
    try:
        get_supabase_admin().table("activity_log").insert({
            "application_id": application_id,
            "actor_id": str(actor.user_id) if actor else None,
            "actor_name": actor_name or (actor.full_name or actor.email if actor else "System"),
            "category": category,
            "event": event,
            "details": details or {},
        }).execute()
    except Exception:  # noqa: BLE001
        logger.exception("Failed to write activity log: %s", event)
