"""
Pydantic schemas for the `probation` table.

Supports the dual-feedback workflow where managers and HR submit
independent feedback before a final status decision.
"""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


# ── Enums ──────────────────────────────────────────────────────────

class ProbationStatus(str, Enum):
    PENDING = "Pending"
    CONFIRMED = "Confirmed"
    EXTENDED = "Extended"
    TERMINATED = "Terminated"


# ── Create ─────────────────────────────────────────────────────────

class ProbationCreate(BaseModel):
    """Payload for creating a probation record."""

    employee_id: UUID = Field(
        ...,
        description="FK to the employee table.",
    )
    start_date: date = Field(
        ...,
        description="Probation start date.",
    )
    end_date: date = Field(
        ...,
        description="Probation end date (default: 3 months from start).",
    )

    @model_validator(mode="after")
    def _end_after_start(self) -> "ProbationCreate":
        if self.end_date <= self.start_date:
            raise ValueError("end_date must be after start_date.")
        return self


# ── Review update ──────────────────────────────────────────────────

class ProbationReviewUpdate(BaseModel):
    """Payload for updating probation with feedback.

    Which fields a caller may set depends on their role — the router
    enforces this before applying the update.
    """

    manager_feedback: str | None = Field(
        default=None, max_length=2000,
        description="Feedback from the Hiring Manager.",
    )
    hr_feedback: str | None = Field(
        default=None, max_length=2000,
        description="Feedback from the HR Admin.",
    )
    final_status: ProbationStatus | None = Field(
        default=None,
        description="Updated probation status (only HR Admin may set).",
    )


# ── Response ───────────────────────────────────────────────────────

class ProbationResponse(BaseModel):
    """Public representation of a probation row."""

    id: UUID
    employee_id: UUID
    start_date: date
    end_date: date
    manager_feedback: str | None = None
    hr_feedback: str | None = None
    final_status: ProbationStatus
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
