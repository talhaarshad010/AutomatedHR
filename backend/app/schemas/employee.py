"""
Pydantic schemas for the `employee` table.

Key design rule: **no PII fields** (name, email, phone) appear here.
PII is always resolved by joining on the `candidate` table at query time.
"""

from datetime import date, datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field

from .candidate import CandidateResponse


# ── Enums ──────────────────────────────────────────────────────────

class EmploymentType(str, Enum):
    FULL_TIME = "Full-Time"
    PART_TIME = "Part-Time"
    CONTRACT = "Contract"


class EmployeeStatus(str, Enum):
    ACTIVE = "Active"
    PROBATION = "Probation"
    TERMINATED = "Terminated"


# ── Create ─────────────────────────────────────────────────────────

class EmployeeCreate(BaseModel):
    """Payload for creating a new employee record.

    Note: There are deliberately **no** name / email / phone fields.
    All PII is inherited from the linked candidate row.
    """

    candidate_id: UUID = Field(
        ...,
        description="FK to the candidate table (1-to-1, must be unique).",
    )
    department: str = Field(
        ..., min_length=1, max_length=100,
        description="Department the employee is joining.",
    )
    designation: str = Field(
        ..., min_length=1, max_length=100,
        description="Job title / designation.",
    )
    joining_date: date = Field(
        ...,
        description="Official date of joining (YYYY-MM-DD).",
    )
    employment_type: EmploymentType = Field(
        default=EmploymentType.FULL_TIME,
        description="Type of employment contract.",
    )
    status: EmployeeStatus = Field(
        default=EmployeeStatus.PROBATION,
        description="Initial employment status (usually Probation).",
    )


# ── Response ───────────────────────────────────────────────────────

class EmployeeResponse(BaseModel):
    """Representation of an employee row (without joined candidate data)."""

    id: UUID
    candidate_id: UUID
    employee_id: str = Field(
        ...,
        description="Human-readable ID like EMP-1001.",
    )
    department: str
    designation: str
    joining_date: date
    employment_type: EmploymentType
    status: EmployeeStatus
    created_at: datetime
    updated_at: datetime

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "employee_id": "EMP-1001",
                "department": "Engineering",
                "designation": "Senior Software Engineer",
                "joining_date": "2026-10-01",
                "employment_type": "Full-Time",
                "status": "Probation",
                "created_at": "2026-08-28T10:00:00Z",
                "updated_at": "2026-08-28T10:00:00Z"
            }
        }
    }


class EmployeeWithCandidateResponse(BaseModel):
    """Employee data enriched with candidate PII via a JOIN.

    This is the schema used in directory listings, profiles, etc.
    """

    id: UUID
    candidate_id: UUID
    employee_id: str
    department: str
    designation: str
    joining_date: date
    employment_type: EmploymentType
    status: EmployeeStatus
    created_at: datetime
    updated_at: datetime

    # Joined from `candidate`
    candidate: CandidateResponse

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "employee_id": "EMP-1001",
                "department": "Engineering",
                "designation": "Senior Software Engineer",
                "joining_date": "2026-10-01",
                "employment_type": "Full-Time",
                "status": "Probation",
                "created_at": "2026-08-28T10:00:00Z",
                "updated_at": "2026-08-28T10:00:00Z",
                "candidate": {
                    "id": "123e4567-e89b-12d3-a456-426614174000",
                    "first_name": "Jane",
                    "last_name": "Doe",
                    "email": "jane@example.com",
                    "phone": "+1234567890",
                    "status": "Hired",
                    "applied_job": "Software Engineer"
                }
            }
        }
    }
