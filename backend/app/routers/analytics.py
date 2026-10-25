"""
Analytics API endpoints.

Endpoints:
  - GET /analytics/hiring-funnel      — conversion rates
  - GET /analytics/attendance-trends   — 30-day Recharts data
"""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends

from ..core.auth import RoleChecker
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..schemas.dashboard import (
    AttendanceTrendPoint,
    AttendanceTrendsResponse,
    HiringFunnelResponse,
    HiringFunnelStage,
)

router = APIRouter(prefix="/post-hiring/analytics", tags=["Analytics"])

_allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])


# ── Hiring funnel ──────────────────────────────────────────────────

@router.get("/hiring-funnel", response_model=HiringFunnelResponse)
async def get_hiring_funnel(
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> HiringFunnelResponse:
    """Calculate the hiring conversion funnel from real data."""
    sb = get_supabase_admin()

    # Applicants come from ATS applications (falls back to bridge candidates)
    statuses = [r["status"] for r in sb.table("application").select("status").execute().data]
    if statuses:
        total_applicants = len(statuses)
    else:
        total_applicants = sb.table("candidate").select("id", count="exact").execute().count or 0
    past_screening = {"HR_Round", "Technical_Round", "CEO_Round", "Finalist", "Offered", "Hired"}
    shortlisted = sum(1 for s in statuses if s in past_screening | {"Screening"})
    interviewed = sum(1 for s in statuses if s in past_screening)

    # Offers by status
    offers_sent = (
        sb.table("offer")
        .select("id", count="exact")
        .in_("status", ["Sent", "Accepted", "Rejected"])
        .execute()
    ).count or 0

    offers_accepted = (
        sb.table("offer")
        .select("id", count="exact")
        .eq("status", "Accepted")
        .execute()
    ).count or 0

    # Employees hired (fully onboarded)
    total_hired = (
        sb.table("employee")
        .select("id", count="exact")
        .execute()
    ).count or 0

    conversion_rate = (
        (offers_accepted / total_applicants * 100)
        if total_applicants > 0
        else 0.0
    )

    stages = [
        HiringFunnelStage(stage="Applicants", count=total_applicants),
        HiringFunnelStage(stage="Shortlisted", count=shortlisted),
        HiringFunnelStage(stage="Interviewed", count=interviewed),
        HiringFunnelStage(stage="Offers Sent", count=offers_sent),
        HiringFunnelStage(stage="Offers Accepted", count=offers_accepted),
        HiringFunnelStage(stage="Hired", count=total_hired),
    ]

    return HiringFunnelResponse(
        stages=stages,
        total_applicants=total_applicants,
        shortlisted=shortlisted,
        interviewed=interviewed,
        offers_sent=offers_sent,
        offers_accepted=offers_accepted,
        hired=total_hired,
        total_accepted=offers_accepted,
        conversion_rate=round(conversion_rate, 1),
    )


# ── Attendance trends ──────────────────────────────────────────────

@router.get("/attendance-trends", response_model=AttendanceTrendsResponse)
async def get_attendance_trends(
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> AttendanceTrendsResponse:
    """Return daily attendance breakdown for the last 30 days.

    Response is shaped exactly as Recharts expects:
    ``[{date, present, absent, late}, ...]``
    """
    sb = get_supabase_admin()

    thirty_days_ago = date.today() - timedelta(days=30)

    result = (
        sb.table("attendance")
        .select("date, status")
        .gte("date", thirty_days_ago.isoformat())
        .order("date")
        .execute()
    )

    # Aggregate by date
    daily: dict[str, dict[str, int]] = {}
    for row in result.data:
        d = row["date"]
        if d not in daily:
            daily[d] = {"present": 0, "absent": 0, "late": 0}

        status_val = row["status"]
        if status_val == "Present":
            daily[d]["present"] += 1
        elif status_val == "Absent":
            daily[d]["absent"] += 1
        elif status_val == "Late":
            daily[d]["late"] += 1

    # Build response sorted by date
    data_points = [
        AttendanceTrendPoint(
            date=date.fromisoformat(d),
            present=counts["present"],
            absent=counts["absent"],
            late=counts["late"],
        )
        for d, counts in sorted(daily.items())
    ]

    return AttendanceTrendsResponse(data=data_points)
