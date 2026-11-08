"""
Employee Profile master endpoint.

Endpoint: GET /profile/{employee_id}
Fetches all data for a single employee in parallel and returns
a unified response.
"""

from __future__ import annotations

import asyncio
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from ..core.auth import get_current_user
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..services.ats_common import assert_employee_access, employee_id_for_user, is_staff, redact_pay

router = APIRouter(prefix="/post-hiring/profile", tags=["Profile"])


def _fetch_employee(sb, employee_id: str) -> dict | None:
    result = (
        sb.table("employee")
        .select("*, candidate(*)")
        .eq("id", employee_id)
        .single()
        .execute()
    )
    return result.data


def _fetch_probation(sb, employee_id: str) -> dict | None:
    result = (
        sb.table("probation")
        .select("*")
        .eq("employee_id", employee_id)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def _fetch_leave_balances(sb, employee_id: str) -> list[dict]:
    result = (
        sb.table("leave_balance")
        .select("*")
        .eq("employee_id", employee_id)
        .execute()
    )
    return result.data


def _fetch_recent_attendance(sb, employee_id: str) -> list[dict]:
    from datetime import date, timedelta

    thirty_days_ago = (date.today() - timedelta(days=30)).isoformat()
    result = (
        sb.table("attendance")
        .select("*")
        .eq("employee_id", employee_id)
        .gte("date", thirty_days_ago)
        .order("date", desc=True)
        .execute()
    )
    return result.data


@router.get("/{employee_id}")
async def get_employee_profile(
    employee_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Fetch the full profile for a single employee.

    Runs queries in parallel via ``asyncio.gather`` for the best
    possible latency.
    """
    assert_employee_access(current_user, str(employee_id))
    sb = get_supabase_admin()
    eid = str(employee_id)

    # Run all fetches concurrently
    loop = asyncio.get_event_loop()
    employee_task = loop.run_in_executor(None, _fetch_employee, sb, eid)
    probation_task = loop.run_in_executor(None, _fetch_probation, sb, eid)
    balances_task = loop.run_in_executor(None, _fetch_leave_balances, sb, eid)
    attendance_task = loop.run_in_executor(None, _fetch_recent_attendance, sb, eid)

    employee, probation, leave_balances, attendance = await asyncio.gather(
        employee_task, probation_task, balances_task, attendance_task
    )

    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found.")

    redact_pay(employee, current_user)
    return {
        "employee": employee,
        "candidate": employee.get("candidate"),
        "probation": probation,
        "leave_balances": leave_balances,
        "recent_attendance": attendance,
    }
