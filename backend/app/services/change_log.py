"""
Undo support: snapshot the rows an action touches and restore them on request.

Usage in a router::

    tracker = ChangeTracker("Rejected Sana Malik", current_user)
    tracker.capture("application", application_id)
    ...perform the update...
    tracker.commit(response)   # adds X-Undo-Id so the UI can offer Undo

Only changed columns are stored. Side effects outside the database (emails
already sent) cannot be recalled.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, Response, status

from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser

logger = logging.getLogger(__name__)

_IGNORED_COLUMNS = {"updated_at"}
_CHUNK = 200


def _read_rows(table: str, key: str, ids: list[str]) -> dict[str, dict[str, Any]]:
    sb = get_supabase_admin()
    found: dict[str, dict[str, Any]] = {}
    for start in range(0, len(ids), _CHUNK):
        rows = sb.table(table).select("*").in_(key, ids[start:start + _CHUNK]).execute().data
        found.update({str(r[key]): r for r in rows})
    return found


class ChangeTracker:
    def __init__(self, label: str, actor: CurrentUser) -> None:
        self.label = label[:255]
        self.actor = actor
        self._pending: list[dict[str, Any]] = []

    def capture(self, table: str, row_id: Any, key: str = "id") -> None:
        """Snapshot an existing row before changing it."""
        before = _read_rows(table, key, [str(row_id)]).get(str(row_id))
        self.add(table, row_id, before, key)

    def add(self, table: str, row_id: Any, before: dict[str, Any] | None, key: str = "id") -> None:
        """Register a row with a snapshot already in hand (``None`` = newly created)."""
        self._pending.append({"table": table, "key": key, "id": str(row_id), "before": before})

    def commit(self, response: Response | None = None) -> str | None:
        """Store the change set; returns its id, or None if nothing changed."""
        groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for item in self._pending:
            groups.setdefault((item["table"], item["key"]), []).append(item)

        entries: list[dict[str, Any]] = []
        for (table, key), items in groups.items():
            after_rows = _read_rows(table, key, [i["id"] for i in items])
            for item in items:
                entry = _diff(table, key, item["id"], item["before"], after_rows.get(item["id"]))
                if entry:
                    entries.append(entry)
        if not entries:
            return None
        try:
            row = get_supabase_admin().table("change_log").insert({
                "label": self.label,
                "actor_id": str(self.actor.user_id),
                "actor_name": self.actor.full_name or self.actor.email,
                "entries": entries,
            }).execute().data[0]
        except Exception:  # noqa: BLE001 — undo history must not break the action itself
            logger.exception("Could not record change: %s", self.label)
            return None
        if response is not None:
            response.headers["X-Undo-Id"] = row["id"]
            response.headers["X-Undo-Label"] = self.label.encode("ascii", "ignore").decode()
        return row["id"]


def _diff(table: str, key: str, row_id: str, before: dict | None, after: dict | None) -> dict[str, Any] | None:
    base = {"table": table, "key": key, "id": row_id}
    if before is None and after is None:
        return None
    if before is None:
        return {**base, "op": "created"}
    if after is None:
        return {**base, "op": "deleted", "before": before}
    columns = [c for c in after if c not in _IGNORED_COLUMNS and before.get(c) != after.get(c)]
    if not columns:
        return None
    return {**base, "op": "updated", "before": {c: before.get(c) for c in columns}, "after": {c: after.get(c) for c in columns}}


def undo_change(change_id: str, actor: CurrentUser, force: bool = False) -> dict[str, Any]:
    sb = get_supabase_admin()
    rows = sb.table("change_log").select("*").eq("id", change_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Change not found.")
    change = rows[0]
    if change["undone_at"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "This change has already been undone.")

    entries = change["entries"]
    if not force:
        for entry in entries:
            if entry["op"] != "updated":
                continue
            current = _read_rows(entry["table"], entry["key"], [entry["id"]]).get(entry["id"])
            if current is None or any(current.get(c) != v for c, v in entry["after"].items()):
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    "This record has been changed again since. Undo the newer change first.",
                )

    for entry in reversed(entries):
        query = sb.table(entry["table"])
        if entry["op"] == "created":
            query.delete().eq(entry["key"], entry["id"]).execute()
        elif entry["op"] == "deleted":
            query.insert(entry["before"]).execute()
        else:
            query.update(entry["before"]).eq(entry["key"], entry["id"]).execute()

    return sb.table("change_log").update({
        "undone_at": datetime.now(timezone.utc).isoformat(),
        "undone_by": actor.full_name or actor.email,
    }).eq("id", change_id).execute().data[0]
