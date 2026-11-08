"""Create, edit and clear attendance by day; shared by the HR grid and CSV import."""

from __future__ import annotations

import zoneinfo
from datetime import date, datetime, time, timezone
from typing import Any

from fastapi import BackgroundTasks, Response

from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from . import email_center
from .change_log import ChangeTracker

WARNING_THRESHOLD = 3
_TIME_FORMATS = ("%H:%M", "%H:%M:%S", "%I:%M %p", "%I:%M%p")


def office_timezone() -> zoneinfo.ZoneInfo:
    rows = get_supabase_admin().table("attendance_policy").select("office_timezone").limit(1).execute().data
    try:
        return zoneinfo.ZoneInfo(rows[0]["office_timezone"])
    except (IndexError, KeyError, zoneinfo.ZoneInfoNotFoundError):
        return zoneinfo.ZoneInfo("Asia/Karachi")


def parse_time(value: str | None) -> time | None:
    if not value or not value.strip():
        return None
    for fmt in _TIME_FORMATS:
        try:
            return datetime.strptime(value.strip().upper(), fmt).time()
        except ValueError:
            continue
    raise ValueError(f"Unrecognised time '{value}' (use HH:MM)")


def fetch_range(start: date, end: date, employee_ids: list[str] | None = None) -> list[dict[str, Any]]:
    """All attendance rows in a date range (pages past PostgREST's row cap)."""
    sb = get_supabase_admin()
    rows: list[dict[str, Any]] = []
    offset = 0
    while True:
        query = sb.table("attendance").select("*").gte("date", start.isoformat()).lte("date", end.isoformat())
        if employee_ids:
            query = query.in_("employee_id", employee_ids)
        page = query.order("date").order("id").range(offset, offset + 999).execute().data
        rows += page
        if len(page) < 1000:
            return rows
        offset += 1000


def apply_marks(
    marks: list[dict[str, Any]],
    actor: CurrentUser,
    label: str,
    response: Response | None,
    background_tasks: BackgroundTasks | None,
) -> dict[str, int]:
    """Upsert or clear days. Each mark: employee_id, date, status (None clears), and optionally
    check_in/check_out ("HH:MM" office time) and notes. Omitted keys keep the existing value."""
    sb = get_supabase_admin()
    tz = office_timezone()
    dates = [date.fromisoformat(str(m["date"])) for m in marks]
    employee_ids = sorted({str(m["employee_id"]) for m in marks})
    existing = {(r["employee_id"], r["date"]): r for r in fetch_range(min(dates), max(dates), employee_ids)}

    def stamp(day: date, value: str | None) -> str | None:
        parsed = parse_time(value)
        return datetime.combine(day, parsed, tz).astimezone(timezone.utc).isoformat() if parsed else None

    tracker = ChangeTracker(label, actor)
    upserts: dict[tuple[str, str], dict[str, Any]] = {}
    deletes: list[str] = []
    for mark, day in zip(marks, dates):
        key = (str(mark["employee_id"]), day.isoformat())
        current = existing.get(key)
        if mark.get("status") is None:
            upserts.pop(key, None)
            if current:
                tracker.add("attendance", current["id"], current)
                deletes.append(current["id"])
            continue
        upserts[key] = {
            "employee_id": key[0],
            "date": key[1],
            "status": mark["status"],
            "check_in_time": stamp(day, mark["check_in"]) if "check_in" in mark else (current or {}).get("check_in_time"),
            "check_out_time": stamp(day, mark["check_out"]) if "check_out" in mark else (current or {}).get("check_out_time"),
            "notes": mark["notes"] if "notes" in mark else (current or {}).get("notes"),
        }

    for start in range(0, len(deletes), 200):
        sb.table("attendance").delete().in_("id", deletes[start:start + 200]).execute()
    payload = list(upserts.values())
    for start in range(0, len(payload), 500):
        saved = sb.table("attendance").upsert(payload[start:start + 500], on_conflict="employee_id,date").execute().data
        for row in saved:
            tracker.add("attendance", row["id"], existing.get((row["employee_id"], row["date"])))
    tracker.commit(response)

    if background_tasks is not None and payload:
        months = sorted({d.strftime("%Y-%m") for d in dates})
        background_tasks.add_task(check_attendance_warnings, employee_ids, months)
    return {"saved": len(payload), "cleared": len(deletes)}


def check_attendance_warnings(employee_ids: list[str], months: list[str]) -> None:
    """Draft a warning when someone reaches the monthly late/absent threshold (once per month)."""
    sb = get_supabase_admin()
    employees = {
        e["id"]: e for e in sb.table("employee").select("id, employee_id, designation, candidate(first_name, last_name, email)").in_(
            "id", employee_ids).execute().data
    }
    for month in months:
        first = date.fromisoformat(f"{month}-01")
        last = date(first.year + (first.month == 12), first.month % 12 + 1, 1).toordinal() - 1
        rows = fetch_range(first, date.fromordinal(last), employee_ids)
        for employee_id, emp in employees.items():
            cand = emp.get("candidate") or {}
            for status_value, issue in (("Late", "late"), ("Absent", "absent")):
                count = sum(1 for r in rows if r["employee_id"] == employee_id and r["status"] == status_value)
                if count < WARNING_THRESHOLD or not cand.get("email"):
                    continue
                email_center.trigger(
                    "attendance_warning",
                    to_email=cand["email"],
                    to_name=f"{cand.get('first_name', '')} {cand.get('last_name', '')}".strip(),
                    context={"month": first.strftime("%B %Y"), "count": count, "issue": issue, "designation": emp["designation"]},
                    related_type="employee", related_id=employee_id,
                    dedupe_key=f"attendance-{issue}-{employee_id}-{month}",
                )
