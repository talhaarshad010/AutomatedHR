"""
Pydantic schemas for attendance, leave balances, leave requests,
and the configurable attendance policy.
"""

from __future__ import annotations

from datetime import date, datetime, time
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


# ── Enums ──────────────────────────────────────────────────────────

class AttendanceStatus(str, Enum):
    PRESENT = "Present"
    ABSENT = "Absent"
    LATE = "Late"
    LEAVE = "Leave"


class LeaveType(str, Enum):
    SICK = "Sick"
    CASUAL = "Casual"
    ANNUAL = "Annual"


class LeaveRequestStatus(str, Enum):
    PENDING = "Pending"
    APPROVED = "Approved"
    REJECTED = "Rejected"


# ── Attendance ─────────────────────────────────────────────────────

class AttendanceResponse(BaseModel):
    """Public representation of an attendance row."""

    id: UUID
    employee_id: UUID
    date: date
    check_in_time: datetime | None = None
    check_out_time: datetime | None = None
    status: AttendanceStatus
    created_at: datetime
    updated_at: datetime

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "employee_id": "123e4567-e89b-12d3-a456-426614174000",
                "date": "2026-08-28",
                "check_in_time": "2026-08-28T09:00:00Z",
                "check_out_time": "2026-08-28T17:00:00Z",
                "status": "Present",
                "created_at": "2026-08-28T10:00:00Z",
                "updated_at": "2026-08-28T10:00:00Z"
            }
        }
    }


# ── Leave balance ──────────────────────────────────────────────────

class LeaveBalanceResponse(BaseModel):
    """Representation of a leave_balance row."""

    id: UUID
    employee_id: UUID
    leave_type: LeaveType
    total_allocated: int
    used: int
    remaining: int

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "employee_id": "123e4567-e89b-12d3-a456-426614174000",
                "leave_type": "Annual",
                "total_allocated": 20,
                "used": 5,
                "remaining": 15
            }
        }
    }


# ── Leave request ──────────────────────────────────────────────────

class LeaveRequestCreate(BaseModel):
    """Payload for an employee to request leave."""

    leave_type: LeaveType = Field(
        ...,
        description="Type of leave requested.",
    )
    start_date: date = Field(
        ...,
        description="First day of leave (YYYY-MM-DD).",
    )
    end_date: date = Field(
        ...,
        description="Last day of leave (YYYY-MM-DD), inclusive.",
    )
    reason: str = Field(
        ..., min_length=1, max_length=500,
        description="Reason for the leave request.",
    )

    @model_validator(mode="after")
    def _validate_dates(self) -> "LeaveRequestCreate":
        if self.end_date < self.start_date:
            raise ValueError("end_date cannot be before start_date.")
        if self.start_date < date.today():
            raise ValueError("Cannot request leave for past dates.")
        return self

    model_config = {
        "json_schema_extra": {
            "example": {
                "leave_type": "Annual",
                "start_date": "2026-09-01",
                "end_date": "2026-09-05",
                "reason": "Family vacation"
            }
        }
    }


class LeaveRequestResponse(BaseModel):
    """Public representation of a leave_request row."""

    id: UUID
    employee_id: UUID
    leave_type: LeaveType
    start_date: date
    end_date: date
    reason: str
    status: LeaveRequestStatus
    created_at: datetime
    updated_at: datetime

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "employee_id": "123e4567-e89b-12d3-a456-426614174000",
                "leave_type": "Annual",
                "start_date": "2026-09-01",
                "end_date": "2026-09-05",
                "reason": "Family vacation",
                "status": "Pending",
                "created_at": "2026-08-28T10:00:00Z",
                "updated_at": "2026-08-28T10:00:00Z"
            }
        }
    }


class LeaveActionRequest(BaseModel):
    """Payload for HR / Manager to approve or reject a leave request."""

    status: LeaveRequestStatus = Field(
        ...,
        description="Approved or Rejected.",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "status": "Approved"
            }
        }
    }


# ── Attendance policy ─────────────────────────────────────────────

class AttendancePolicyCreate(BaseModel):
    """Payload for HR Admin to configure the attendance policy."""

    office_start_time: time = Field(
        ...,
        description="Office start time (HH:MM).",
    )
    grace_period_minutes: int = Field(
        ..., ge=0, le=120,
        description="Grace period in minutes after office_start_time.",
    )
    office_timezone: str = Field(
        default="Asia/Karachi",
        description="IANA timezone string for the office.",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "office_start_time": "09:00:00",
                "grace_period_minutes": 15,
                "office_timezone": "Asia/Karachi"
            }
        }
    }


class AttendancePolicyResponse(BaseModel):
    """Public representation of the attendance_policy row."""

    id: UUID
    office_start_time: time
    grace_period_minutes: int
    office_timezone: str
    updated_at: datetime

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "office_start_time": "09:00:00",
                "grace_period_minutes": 15,
                "office_timezone": "Asia/Karachi",
                "updated_at": "2026-08-28T10:00:00Z"
            }
        }
    }
