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

from datetime import date, datetime, time, timedelta
from uuid import UUID

import zoneinfo

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..core.auth import get_current_hr_admin, get_current_user
from ..core.supabase_client import get_supabase_admin
from ..schemas.attendance import (
    AttendancePolicyCreate,
    AttendancePolicyResponse,
    AttendanceResponse,
    AttendanceStatus,
)
from ..schemas.auth import CurrentUser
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
