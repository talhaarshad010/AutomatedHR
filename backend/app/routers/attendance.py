"""
Attendance API endpoints.

Implements the configurable attendance policy:
  - POST  /attendance/check-in    — server-side timestamp, configurable late threshold
  - POST  /attendance/check-out   — update today's record
  - GET   /attendance             — attendance log
  - GET   /attendance/policy      — current policy
  - PATCH /attendance/policy      — HR Admin configures policy
"""

from __future__ import annotations

import csv
import io
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID

import zoneinfo

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import StreamingResponse

from ..core.auth import get_current_hr_admin, get_current_user, require_recruiter
from ..core.supabase_client import get_supabase_admin
from ..schemas.attendance import (
    AttendancePolicyCreate,
    AttendancePolicyResponse,
    AttendanceResponse,
    AttendanceStatus,
)
from ..schemas.ats import AttendanceMarkBatch
from ..schemas.auth import CurrentUser
from ..services.attendance_marks import apply_marks, fetch_range, office_timezone, parse_time
from ..services.ats_common import assert_employee_access, employee_id_for_user, is_staff

router = APIRouter(prefix="/post-hiring/attendance", tags=["Attendance"])


# ── Helpers ────────────────────────────────────────────────────────

def _get_policy(sb) -> dict:
    """Fetch the singleton attendance policy row."""
    result = sb.table("attendance_policy").select("*").limit(1).execute()
    if not result.data:
        # Fallback defaults
        return {
            "office_start_time": "09:00:00",
            "grace_period_minutes": 15,
            "office_timezone": "Asia/Karachi",
        }
    return result.data[0]


def _resolve_employee_id(sb, user: CurrentUser) -> str:
    """Resolve the employee UUID linked to the authenticated user."""
    from ..services.ats_common import employee_id_for_user

    employee_id = employee_id_for_user(user)
    if employee_id:
        return employee_id
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="No employee record found for the current user.",
    )


# ── Check-in ──────────────────────────────────────────────────────

@router.post("/check-in", response_model=AttendanceResponse)
async def check_in(
    employee_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Record an employee check-in using the server-side timestamp.

    The status (Present vs Late) is determined by the configurable
    attendance policy — never hardcoded.
    """
    assert_employee_access(current_user, str(employee_id))
    sb = get_supabase_admin()
    policy = _get_policy(sb)

    # Use server time in the office timezone
    try:
        tz = zoneinfo.ZoneInfo(policy["office_timezone"])
    except (KeyError, zoneinfo.ZoneInfoNotFoundError):
        tz = zoneinfo.ZoneInfo("Asia/Karachi")

    now = datetime.now(tz)
    today = now.date()

    # Parse office start time
    start_parts = policy["office_start_time"].split(":")
    office_start = time(int(start_parts[0]), int(start_parts[1]))
    grace_minutes = policy.get("grace_period_minutes", 15)

    # Calculate cutoff: office_start_time + grace_period_minutes
    cutoff_dt = datetime.combine(today, office_start) + timedelta(minutes=grace_minutes)
    cutoff_time = cutoff_dt.time()

    # Determine status
    if now.time() <= cutoff_time:
        att_status = AttendanceStatus.PRESENT.value
    else:
        att_status = AttendanceStatus.LATE.value

    # Check if already checked in today
    existing = (
        sb.table("attendance")
        .select("id")
        .eq("employee_id", str(employee_id))
        .eq("date", today.isoformat())
        .execute()
    )
    if existing.data:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Already checked in today.",
        )

    record = {
        "employee_id": str(employee_id),
        "date": today.isoformat(),
        "check_in_time": now.isoformat(),
        "status": att_status,
    }

    result = sb.table("attendance").insert(record).execute()
    return result.data[0]


# ── Check-out ─────────────────────────────────────────────────────

@router.post("/check-out", response_model=AttendanceResponse)
async def check_out(
    employee_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Record an employee check-out using the server-side timestamp."""
    assert_employee_access(current_user, str(employee_id))
    sb = get_supabase_admin()
    policy = _get_policy(sb)

    try:
        tz = zoneinfo.ZoneInfo(policy["office_timezone"])
    except (KeyError, zoneinfo.ZoneInfoNotFoundError):
        tz = zoneinfo.ZoneInfo("Asia/Karachi")

    now = datetime.now(tz)
    today = now.date()

    result = (
        sb.table("attendance")
        .update({"check_out_time": now.isoformat()})
        .eq("employee_id", str(employee_id))
        .eq("date", today.isoformat())
        .execute()
    )

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No check-in found for today. Check in first.",
        )

    return result.data[0]


# ── Attendance log ────────────────────────────────────────────────

@router.get("", response_model=list[AttendanceResponse])
async def list_attendance(
    employee_id: UUID | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: CurrentUser = Depends(get_current_user),
) -> list[dict]:
    """Fetch attendance records with optional filters."""
    if not is_staff(current_user):
        employee_id = employee_id_for_user(current_user)
        if employee_id is None:
            return []
    sb = get_supabase_admin()
    query = (
        sb.table("attendance")
        .select("*")
        .order("date", desc=True)
        .range(offset, offset + limit - 1)
    )

    if employee_id:
        query = query.eq("employee_id", str(employee_id))
    if start_date:
        query = query.gte("date", start_date.isoformat())
    if end_date:
        query = query.lte("date", end_date.isoformat())

    result = query.execute()
    return result.data


# ── HR marking: daily, monthly, CSV ───────────────────────────────

def _staff_employees() -> list[dict[str, Any]]:
    rows = get_supabase_admin().table("employee").select(
        "id, employee_id, department, designation, joining_date, status, candidate(first_name, last_name, email)"
    ).neq("status", "Terminated").order("employee_id").execute().data
    out = []
    for e in rows:
        cand = e.pop("candidate", None) or {}
        e["name"] = f"{cand.get('first_name', '')} {cand.get('last_name', '')}".strip()
        e["email"] = cand.get("email")
        out.append(e)
    return out


@router.get("/grid")
async def attendance_grid(
    start_date: date,
    end_date: date,
    _user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    """Every current employee plus their attendance in the range, for the daily and monthly screens."""
    if end_date < start_date or (end_date - start_date).days > 62:
        raise HTTPException(status_code=422, detail="Choose a date range of up to two months.")
    tz = office_timezone()

    def local(value: str | None) -> str | None:
        return datetime.fromisoformat(value).astimezone(tz).strftime("%H:%M") if value else None

    records = fetch_range(start_date, end_date)
    for r in records:
        r["check_in"] = local(r.get("check_in_time"))
        r["check_out"] = local(r.get("check_out_time"))
    return {"employees": _staff_employees(), "records": records}


@router.put("/mark")
async def mark_attendance(
    payload: AttendanceMarkBatch,
    background_tasks: BackgroundTasks,
    response: Response,
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, int]:
    """Create, edit or clear any days, past or present."""
    marks = [r.model_dump(mode="json", exclude_unset=True) for r in payload.records]
    label = payload.label or f"Updated attendance ({len(marks)} day{'s' if len(marks) != 1 else ''})"
    try:
        return apply_marks(marks, current_user, label, response, background_tasks)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


_STATUS_ALIASES = {
    "p": "Present", "present": "Present", "a": "Absent", "absent": "Absent",
    "l": "Late", "late": "Late", "lv": "Leave", "leave": "Leave", "on leave": "Leave",
}
_DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d-%b-%Y", "%d %b %Y")
_HEADER_ALIASES = {
    "employee_id": {"employee_id", "employee id", "emp id", "id", "employee code", "code"},
    "date": {"date", "day"},
    "status": {"status", "attendance"},
    "check_in": {"check_in", "check in", "in", "time in"},
    "check_out": {"check_out", "check out", "out", "time out"},
    "notes": {"notes", "note", "remarks"},
}


def _parse_date(value: str) -> date:
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(value.strip(), fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Unrecognised date '{value}' (use YYYY-MM-DD or DD/MM/YYYY)")


@router.post("/import")
async def import_attendance(
    background_tasks: BackgroundTasks,
    response: Response,
    file: UploadFile = File(...),
    current_user: CurrentUser = Depends(require_recruiter),
) -> dict[str, Any]:
    """Mark attendance from a CSV. Valid rows are saved; bad rows are reported by line number."""
    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV must be 5 MB or smaller.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    reader = csv.DictReader(io.StringIO(text))
    columns: dict[str, str] = {}
    for header in reader.fieldnames or []:
        cleaned = header.strip().lower()
        for canonical, aliases in _HEADER_ALIASES.items():
            if cleaned in aliases:
                columns[canonical] = header
    missing = [c for c in ("employee_id", "date", "status") if c not in columns]
    if missing:
        raise HTTPException(status_code=422, detail=f"CSV is missing column(s): {', '.join(missing)}.")

    codes = {e["employee_id"]: e for e in _staff_employees()}
    marks: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    for line, row in enumerate(reader, start=2):
        if not any((v or "").strip() for v in row.values()):
            continue
        try:
            code = (row[columns["employee_id"]] or "").strip()
            employee = codes.get(code)
            if not employee:
                raise ValueError(f"No current employee with ID '{code}'")
            status_value = _STATUS_ALIASES.get((row[columns["status"]] or "").strip().lower())
            if not status_value:
                raise ValueError(f"Unrecognised status '{row[columns['status']]}' (use Present, Absent, Late or Leave)")
            mark: dict[str, Any] = {
                "employee_id": employee["id"], "date": _parse_date(row[columns["date"]] or "").isoformat(), "status": status_value,
            }
            for optional in ("check_in", "check_out"):
                if optional in columns and (row[columns[optional]] or "").strip():
                    parse_time(row[columns[optional]])
                    mark[optional] = row[columns[optional]]
            if "notes" in columns and (row[columns["notes"]] or "").strip():
                mark["notes"] = row[columns["notes"]].strip()[:500]
            marks.append(mark)
        except ValueError as exc:
            errors.append({"line": line, "error": str(exc)})

    if len(marks) > 20000:
        raise HTTPException(status_code=422, detail="Please import at most 20,000 rows at a time.")
    result = {"saved": 0, "cleared": 0}
    if marks:
        # Bulk rows must carry the same keys for one upsert; missing times keep existing values
        result = apply_marks(marks, current_user, f"Imported attendance from {file.filename or 'CSV'}", response, background_tasks)
    return {"imported": result["saved"], "errors": errors}


@router.get("/import-template")
async def import_template(_user: CurrentUser = Depends(require_recruiter)) -> StreamingResponse:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["employee_id", "date", "status", "check_in", "check_out", "notes"])
    today = date.today().isoformat()
    for e in _staff_employees():
        writer.writerow([e["employee_id"], today, "Present", "09:00", "17:00", ""])
    return StreamingResponse(iter([buffer.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": 'attachment; filename="attendance_template.csv"'})


@router.get("/export.csv")
async def export_attendance(
    start_date: date,
    end_date: date,
    _user: CurrentUser = Depends(require_recruiter),
) -> StreamingResponse:
    tz = office_timezone()
    people = {e["id"]: e for e in _staff_employees()}
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["employee_id", "name", "department", "date", "status", "check_in", "check_out", "notes"])
    for r in fetch_range(start_date, end_date):
        e = people.get(r["employee_id"])
        if not e:
            continue
        times = [datetime.fromisoformat(v).astimezone(tz).strftime("%H:%M") if v else "" for v in (r.get("check_in_time"), r.get("check_out_time"))]
        writer.writerow([e["employee_id"], e["name"], e["department"], r["date"], r["status"], *times, r.get("notes") or ""])
    return StreamingResponse(iter(["\ufeff" + buffer.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="attendance_{start_date}_{end_date}.csv"'})


# ── Policy: read ──────────────────────────────────────────────────

@router.get("/policy", response_model=AttendancePolicyResponse)
async def get_attendance_policy(
    _current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Return the current attendance policy."""
    sb = get_supabase_admin()
    policy = _get_policy(sb)
    return policy


# ── Policy: update ────────────────────────────────────────────────

@router.patch("/policy", response_model=AttendancePolicyResponse)
async def update_attendance_policy(
    payload: AttendancePolicyCreate,
    _current_user: CurrentUser = Depends(get_current_hr_admin),
) -> dict:
    """HR Admin updates the attendance policy."""
    sb = get_supabase_admin()

    # Get the singleton policy row
    existing = sb.table("attendance_policy").select("id").limit(1).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="Attendance policy not found.")

    policy_id = existing.data[0]["id"]

    update_data = {
        "office_start_time": payload.office_start_time.isoformat(),
        "grace_period_minutes": payload.grace_period_minutes,
        "office_timezone": payload.office_timezone,
    }

    result = (
        sb.table("attendance_policy")
        .update(update_data)
        .eq("id", policy_id)
        .execute()
    )

    return result.data[0]
