"""
Pydantic schemas for Employee Performance Management.
"""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field


class ReviewType(str, Enum):
    PROBATION = "Probation"
    QUARTERLY = "Quarterly"
    ANNUAL = "Annual"
    AD_HOC = "Ad Hoc"


class ReviewStatus(str, Enum):
    DRAFT = "Draft"
    PENDING = "Pending"
    SUBMITTED = "Submitted"
    ACKNOWLEDGED = "Acknowledged"


class PerformanceReviewCreate(BaseModel):
    """Payload to create a new performance review."""

    employee_id: UUID
    review_period_start: date
    review_period_end: date
    review_type: ReviewType
    overall_rating: int | None = Field(None, ge=1, le=5)
    manager_feedback: str | None = None
    goals: str | None = None
    achievements: str | None = None
    areas_for_improvement: str | None = None


class PerformanceReviewUpdate(BaseModel):
    """Payload to update an existing draft review."""

    review_period_start: date | None = None
    review_period_end: date | None = None
    review_type: ReviewType | None = None
    overall_rating: int | None = Field(None, ge=1, le=5)
    manager_feedback: str | None = None
    goals: str | None = None
    achievements: str | None = None
    areas_for_improvement: str | None = None


class PerformanceReviewEmployeeFeedback(BaseModel):
    """Payload for an employee to provide feedback."""

    employee_feedback: str


class PerformanceReviewResponse(BaseModel):
    """Public representation of a performance review."""

    id: UUID
    employee_id: UUID
    reviewer_id: UUID
    review_period_start: date
    review_period_end: date
    review_type: ReviewType
    overall_rating: int | None = None
    manager_feedback: str | None = None
    employee_feedback: str | None = None
    goals: str | None = None
    achievements: str | None = None
    areas_for_improvement: str | None = None
    status: ReviewStatus
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
