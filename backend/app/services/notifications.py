"""In-app notifications (the `notification` table)."""

from __future__ import annotations

import logging

from ..core.supabase_client import get_supabase_admin

logger = logging.getLogger(__name__)


def notify_user(
    user_id: str,
    notification_type: str,
    title: str,
    message: str,
    *,
    entity_type: str | None = None,
    entity_id: str | None = None,
) -> None:
    """Create an in-app notification. Never raises."""
    try:
        get_supabase_admin().table("notification").insert({
            "recipient_user_id": user_id,
            "notification_type": notification_type,
            "title": title[:255],
            "message": message,
            "related_entity_type": entity_type,
            "related_entity_id": entity_id,
        }).execute()
    except Exception:  # noqa: BLE001
        logger.exception("Failed to create notification for %s", user_id)
