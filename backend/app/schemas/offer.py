"""
Pydantic schemas for the `offer` table.

Covers creation, response, and status-tracking fields including
the decoupled email delivery status.
"""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


# ── Enums ──────────────────────────────────────────────────────────

class OfferStatus(str, Enum):
    DRAFT = "Draft"
    SENT = "Sent"
    ACCEPTED = "Accepted"
    REJECTED = "Rejected"


class EmailDeliveryStatus(str, Enum):
    PENDING = "Pending"
    SENT = "Sent"
    FAILED = "Failed"


# ── Create ─────────────────────────────────────────────────────────

class OfferCreate(BaseModel):
    """Payload for generating a new offer."""

    candidate_id: UUID = Field(
        ...,
        description="FK to the candidate table.",
    )
    salary: float = Field(
        ..., gt=0,
        description="Offered salary (must be > 0).",
    )
    joining_date: date = Field(
        ...,
        description="Proposed date of joining (YYYY-MM-DD).",
    )
    expiry_date: date = Field(
        ...,
        description="Date after which the offer expires (YYYY-MM-DD).",
    )
    designation: str = Field(
        ..., min_length=1, max_length=150,
        description="Job title for the offer letter.",
    )
    department: str = Field(
        ..., min_length=1, max_length=100,
        description="Department the candidate is being offered a role in.",
    )

    @model_validator(mode="after")
    def _validate_dates(self) -> "OfferCreate":
        today = date.today()
        if self.expiry_date <= today:
            raise ValueError("expiry_date must be in the future.")
        if self.joining_date < today:
            raise ValueError("joining_date cannot be in the past.")
        if self.expiry_date <= self.joining_date:
            raise ValueError("expiry_date must be after joining_date.")
        return self

    model_config = {
        "json_schema_extra": {
            "example": {
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "salary": 150000.0,
                "joining_date": "2026-10-01",
                "expiry_date": "2026-10-15",
                "designation": "Senior Software Engineer",
                "department": "Engineering"
            }
        }
    }


# ── Update (status change) ─────────────────────────────────────────

class OfferStatusUpdate(BaseModel):
    """Payload for accepting / rejecting an offer."""

    status: OfferStatus = Field(
        ...,
        description="New status for the offer.",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "status": "Accepted"
            }
        }
    }


# ── Response ───────────────────────────────────────────────────────

class OfferResponse(BaseModel):
    """Public representation of an offer row."""

    id: UUID
    candidate_id: UUID
    salary: float
    joining_date: date
    expiry_date: date
    designation: str
    department: str
    storage_path: str | None = None
    status: OfferStatus
    email_delivery_status: EmailDeliveryStatus
    created_at: datetime
    updated_at: datetime

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "salary": 150000.0,
                "joining_date": "2026-10-01",
                "expiry_date": "2026-10-15",
                "designation": "Senior Software Engineer",
                "department": "Engineering",
                "storage_path": "offers/a1b2c3d4.pdf",
                "status": "Accepted",
                "email_delivery_status": "Sent",
                "created_at": "2026-08-28T10:00:00Z",
                "updated_at": "2026-08-28T10:00:00Z"
            }
        }
    }
