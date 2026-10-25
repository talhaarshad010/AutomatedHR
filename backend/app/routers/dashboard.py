"""
Dashboard KPIs API.

Endpoint: GET /dashboard-kpis
Returns aggregated metrics using SQL COUNT() queries.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from ..core.auth import get_current_hr_admin
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..schemas.dashboard import DashboardKPIs

router = APIRouter(prefix="/post-hiring", tags=["Dashboard"])


@router.get("/dashboard-kpis", response_model=DashboardKPIs)
async def get_dashboard_kpis(
    _current_user: CurrentUser = Depends(get_current_hr_admin),
) -> DashboardKPIs:
    """Return aggregated KPI metrics for the HR dashboard.

    Uses server-side COUNT queries — not array-length counting.
    """
    sb = get_supabase_admin()

    # Total active employees
    emp_result = sb.table("employee").select("id", count="exact").execute()
    total_employees = emp_result.count or 0

    # Pending offers (status = 'Sent')
    offer_result = (
        sb.table("offer")
        .select("id", count="exact")
        .eq("status", "Sent")
        .execute()
    )
    pending_offers = offer_result.count or 0

    # Candidates in onboarding (have tasks not yet all completed)
    onboarding_result = (
        sb.table("onboarding_task")
        .select("candidate_id", count="exact")
        .neq("status", "Completed")
        .execute()
    )
    onboarding_candidates = onboarding_result.count or 0

    # Pending leave requests
    leave_result = (
        sb.table("leave_request")
        .select("id", count="exact")
        .eq("status", "Pending")
        .execute()
    )
    pending_leave_requests = leave_result.count or 0

    return DashboardKPIs(
        total_employees=total_employees,
        pending_offers=pending_offers,
        onboarding_candidates=onboarding_candidates,
        pending_leave_requests=pending_leave_requests,
    )
