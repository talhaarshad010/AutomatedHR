"""Read/write the single-row `system_settings` table (scoring weights, thresholds)."""

from __future__ import annotations

import time
from typing import Any

from ..core.supabase_client import get_supabase_admin

DEFAULTS: dict[str, Any] = {
    "weights": {"skills": 0.30, "experience_context": 0.50, "years": 0.10, "education": 0.10},
    "resume_weight": 0.40,
    "promotion_threshold": 70,
    "auto_email": True,
    "model_version": "v1.0",
}

_CACHE_TTL_SECONDS = 15
_cache: dict[str, Any] = {"value": None, "at": 0.0}


def get_settings(force: bool = False) -> dict[str, Any]:
    """Return current settings (cached briefly to avoid a DB hit per request)."""
    if not force and _cache["value"] is not None and time.time() - _cache["at"] < _CACHE_TTL_SECONDS:
        return _cache["value"]
    result = get_supabase_admin().table("system_settings").select("*").eq("id", 1).limit(1).execute()
    value = {**DEFAULTS, **(result.data[0] if result.data else {})}
    value["resume_weight"] = float(value["resume_weight"])
    _cache.update(value=value, at=time.time())
    return value


def update_settings(changes: dict[str, Any], updated_by: str | None) -> dict[str, Any]:
    payload = {
        **changes,
        "updated_by": updated_by,
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    get_supabase_admin().table("system_settings").update(payload).eq("id", 1).execute()
    return get_settings(force=True)
