"""
Pydantic schemas for dashboard KPIs and analytics responses.

Analytics responses are shaped to match Recharts' expected data
format (array of objects) so the frontend has zero parsing work.
"""

from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field


# ── Dashboard KPIs ─────────────────────────────────────────────────

class DashboardKPIs(BaseModel):
    """Aggregated metrics for the HR Admin dashboard."""

    total_employees: int = Field(..., ge=0)
    pending_offers: int = Field(..., ge=0)
    onboarding_candidates: int = Field(..., ge=0)
    pending_leave_requests: int = Field(..., ge=0)


# ── Hiring funnel ──────────────────────────────────────────────────

class HiringFunnelStage(BaseModel):
    """A single stage in the hiring funnel."""

    stage: str
    count: int = Field(..., ge=0)


class HiringFunnelResponse(BaseModel):
    """Hiring funnel data for the analytics chart."""

    stages: list[HiringFunnelStage]
    total_applicants: int = Field(..., ge=0)
    shortlisted: int = Field(0, ge=0)
    interviewed: int = Field(0, ge=0)
    offers_sent: int = Field(0, ge=0)
    offers_accepted: int = Field(0, ge=0)
    hired: int = Field(0, ge=0)
    total_accepted: int = Field(..., ge=0)
    conversion_rate: float = Field(
        ..., ge=0, le=100,
        description="Percentage of applicants who accepted offers.",
    )


# ── Attendance trends ──────────────────────────────────────────────

class AttendanceTrendPoint(BaseModel):
    """A single data point for the attendance trends line chart.

    Shaped exactly as Recharts expects: { date, present, absent, late }.
    """

    date: date
    present: int = Field(..., ge=0)
    absent: int = Field(..., ge=0)
    late: int = Field(..., ge=0)


class AttendanceTrendsResponse(BaseModel):
    """30-day attendance trend data for Recharts."""

    data: list[AttendanceTrendPoint]
