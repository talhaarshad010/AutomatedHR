"""
Template-driven email: every system trigger renders a saved template and is
either sent straight away or held as a draft for HR, per the template's mode.
Templates flagged `use_ai` are personalised by Gemini and fall back to the
plain template wording when AI is unavailable.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any

from ..core.supabase_client import get_supabase_admin
from . import gemini
from .email_service import send_text_email
from .system_settings import get_settings

logger = logging.getLogger(__name__)

_PLACEHOLDER = re.compile(r"\{\{\s*(\w+)\s*\}\}")


def render(text: str, context: dict[str, Any]) -> str:
    return _PLACEHOLDER.sub(lambda m: str(context.get(m.group(1), "") or ""), text)


def deliver(row: dict[str, Any]) -> dict[str, Any]:
    """Send an outbox row and record the outcome."""
    sb = get_supabase_admin()
    update: dict[str, Any]
    try:
        delivered = send_text_email(row["recipient_email"], row["subject"], row["body"])
        update = {"status": "Sent" if delivered else "Undelivered", "error": None if delivered else "SMTP is not configured.",
                  "sent_at": datetime.now(timezone.utc).isoformat() if delivered else None}
    except Exception as exc:  # noqa: BLE001
        logger.exception("Failed to send email %s", row["id"])
        update = {"status": "Failed", "error": str(exc)[:500]}
    return sb.table("email_outbox").update(update).eq("id", row["id"]).execute().data[0]


def trigger(
    key: str,
    *,
    to_email: str,
    to_name: str,
    context: dict[str, Any],
    related_type: str | None = None,
    related_id: str | None = None,
    dedupe_key: str | None = None,
) -> None:
    """Handle a system event. Safe to run as a background task; never raises."""
    try:
        sb = get_supabase_admin()
        rows = sb.table("email_template").select("*").eq("key", key).limit(1).execute().data
        if not rows or rows[0]["delivery_mode"] == "off":
            return
        template = rows[0]
        if dedupe_key and sb.table("email_outbox").select("id").eq("dedupe_key", dedupe_key).limit(1).execute().data:
            return

        context = {"name": to_name, **context}
        subject, body = render(template["subject"], context), render(template["body"], context)
        ai_generated = False
        if template["use_ai"] and gemini.is_configured():
            try:
                drafted = gemini.compose_email(template["name"], context, subject, body)
                subject, body, ai_generated = drafted["subject"], drafted["body"], True
            except gemini.GeminiUnavailable:
                logger.warning("AI drafting unavailable for %s; using template", key)

        row = sb.table("email_outbox").insert({
            "template_key": key, "recipient_email": to_email, "recipient_name": to_name,
            "subject": subject[:255], "body": body, "ai_generated": ai_generated,
            "related_type": related_type, "related_id": related_id, "dedupe_key": dedupe_key,
        }).execute().data[0]
        # With auto-email switched off everything waits in Drafts
        if template["delivery_mode"] == "auto" and get_settings()["auto_email"]:
            deliver(row)
    except Exception:  # noqa: BLE001
        logger.exception("Email trigger %s failed", key)
