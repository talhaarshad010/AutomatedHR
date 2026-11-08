"""
Leave Management API endpoints.

Endpoints:
  - GET   /leaves                — list leave requests
  - POST  /leaves                — employee submits a request
  - POST  /leaves/{id}/approve   — HR/Manager approves or rejects
"""

from __future__ import annotations

from datetime import date, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from ..core.auth import RoleChecker, get_current_user
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.attendance import (
    AttendanceStatus,
    LeaveActionRequest,
    LeaveRequestCreate,
    LeaveRequestResponse,
    LeaveRequestStatus,
)
from ..schemas.auth import CurrentUser
from ..services.ats_common import assert_employee_access, employee_id_for_user, is_staff
from ..services.attendance_marks import fetch_range
from ..services.change_log import ChangeTracker

router = APIRouter(prefix="/post-hiring/leaves", tags=["Leaves"])

_allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])


# ── Helpers ────────────────────────────────────────────────────────

def _count_weekdays(start: date, end: date) -> int:
    """Count weekdays between start and end (inclusive)."""
    count = 0
    current = start
    while current <= end:
        if current.weekday() < 5:  # Mon=0 … Fri=4
            count += 1
        current += timedelta(days=1)
    return count


def _prefill_attendance_for_leave(
    employee_id: str,
    start_date: date,
    end_date: date,
) -> None:
    """Create attendance records with status 'Leave' for approved days.

    Batch inserts to avoid one-at-a-time overhead.  Skips weekends.
    """
    sb = get_supabase_admin()
    records = []
    current = start_date
    while current <= end_date:
        if current.weekday() < 5:  # weekday
            records.append({
                "employee_id": employee_id,
                "date": current.isoformat(),
                "status": AttendanceStatus.LEAVE.value,
            })
        current += timedelta(days=1)

    if records:
        # Use upsert to handle any existing attendance records
        sb.table("attendance").upsert(
            records,
            on_conflict="employee_id,date",
        ).execute()


# ── List leave requests ───────────────────────────────────────────

@router.get("", response_model=list[LeaveRequestResponse])
async def list_leave_requests(
    employee_id: UUID | None = None,
    status_filter: LeaveRequestStatus | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: CurrentUser = Depends(get_current_user),
) -> list[dict]:
    """List leave requests with optional filtering."""
    if not is_staff(current_user):
        employee_id = employee_id_for_user(current_user)
        if employee_id is None:
            return []
    sb = get_supabase_admin()
    query = (
        sb.table("leave_request")
        .select("*")
        .order("created_at", desc=True)
        .range(offset, offset + limit - 1)
    )

    if employee_id:
        query = query.eq("employee_id", str(employee_id))
    if status_filter:
        query = query.eq("status", status_filter.value)

    result = query.execute()
    return result.data


# ── Submit leave request ──────────────────────────────────────────

@router.post("", response_model=LeaveRequestResponse, status_code=status.HTTP_201_CREATED)
async def submit_leave_request(
    employee_id: UUID,
    payload: LeaveRequestCreate,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Employee submits a leave request.

    Validates the request against the employee's leave balance
    before creating the record.
    """
    assert_employee_access(current_user, str(employee_id))
    sb = get_supabase_admin()

    # Validate balance
    balance_result = (
        sb.table("leave_balance")
        .select("*")
        .eq("employee_id", str(employee_id))
        .eq("leave_type", payload.leave_type.value)
        .single()
        .execute()
    )
    balance = balance_result.data

    if not balance:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No leave balance found for type '{payload.leave_type.value}'.",
        )

    days_requested = _count_weekdays(payload.start_date, payload.end_date)

    if days_requested > balance["remaining"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Insufficient leave balance. "
                f"Requested: {days_requested} days. "
                f"Remaining: {balance['remaining']} days."
            ),
        )

    leave_data = {
        "employee_id": str(employee_id),
        "leave_type": payload.leave_type.value,
        "start_date": payload.start_date.isoformat(),
        "end_date": payload.end_date.isoformat(),
        "reason": payload.reason,
        "status": LeaveRequestStatus.PENDING.value,
    }

    result = sb.table("leave_request").insert(leave_data).execute()
    return result.data[0]


# ── Approve / Reject ──────────────────────────────────────────────

@router.post("/{leave_id}/approve", response_model=LeaveRequestResponse)
async def approve_or_reject_leave(
    leave_id: UUID,
    payload: LeaveActionRequest,
    response: Response,
    current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> dict:
    """HR/Manager approves or rejects a leave request.

    On approval:
    1. Deduct days from ``leave_balance.remaining`` (transactionally).
    2. Pre-fill attendance records with status 'Leave' via BackgroundTasks.
    """
    sb = get_supabase_admin()

    # Fetch the leave request
    lr_result = sb.table("leave_request").select("*").eq("id", str(leave_id)).single().execute()
    leave_req = lr_result.data
    if not leave_req:
        raise HTTPException(status_code=404, detail="Leave request not found.")

    if leave_req["status"] != LeaveRequestStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This leave request has already been processed.",
        )

    tracker = ChangeTracker(f"{payload.status.value} leave request", current_user)
    tracker.capture("leave_request", leave_id)

    # Update status
    update_result = (
        sb.table("leave_request")
        .update({"status": payload.status.value})
        .eq("id", str(leave_id))
        .execute()
    )

    if payload.status == LeaveRequestStatus.APPROVED:
        # Deduct from balance
        days = _count_weekdays(
            date.fromisoformat(leave_req["start_date"]),
            date.fromisoformat(leave_req["end_date"]),
        )

        balance_result = (
            sb.table("leave_balance")
            .select("*")
            .eq("employee_id", leave_req["employee_id"])
            .eq("leave_type", leave_req["leave_type"])
            .single()
            .execute()
        )
        balance = balance_result.data

        if balance:
            tracker.add("leave_balance", balance["id"], balance)
            new_used = balance["used"] + days
            new_remaining = balance["remaining"] - days
            sb.table("leave_balance").update({
                "used": new_used,
                "remaining": max(new_remaining, 0),
            }).eq("id", balance["id"]).execute()

        # Pre-fill attendance, including in undo
        leave_start = date.fromisoformat(leave_req["start_date"])
        leave_end = date.fromisoformat(leave_req["end_date"])
        before = {r["date"]: r for r in fetch_range(leave_start, leave_end, [leave_req["employee_id"]])}
        _prefill_attendance_for_leave(employee_id=leave_req["employee_id"], start_date=leave_start, end_date=leave_end)
        for row in fetch_range(leave_start, leave_end, [leave_req["employee_id"]]):
            tracker.add("attendance", row["id"], before.get(row["date"]))

    tracker.commit(response)
    return update_result.data[0]
