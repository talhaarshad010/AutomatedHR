"""
Pydantic schemas for the `onboarding_task` table.

Tracks tasks assigned to IT / HR / Manager / Employee during onboarding.
"""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field


# ── Enums ──────────────────────────────────────────────────────────

class TaskCategory(str, Enum):
    HR = "HR"
    IT = "IT"
    MANAGER = "Manager"
    EMPLOYEE = "Employee"


class TaskStatus(str, Enum):
    PENDING = "Pending"
    IN_PROGRESS = "In Progress"
    COMPLETED = "Completed"


# ── Create ─────────────────────────────────────────────────────────

class OnboardingTaskCreate(BaseModel):
    """Payload for creating a new onboarding task."""

    candidate_id: UUID = Field(
        ...,
        description="FK to the candidate this task belongs to.",
    )
    assigned_user_id: UUID = Field(
        ...,
        description="FK to the auth user responsible for this task.",
    )
    task_name: str = Field(
        ..., min_length=1, max_length=200,
        description="Short description of the task.",
    )
    category: TaskCategory = Field(
        ...,
        description="Department category responsible for the task.",
    )
    due_date: date = Field(
        ...,
        description="When the task is due (YYYY-MM-DD).",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "assigned_user_id": "987e6543-e21b-12d3-a456-426614174111",
                "task_name": "Setup email and Slack accounts",
                "category": "IT",
                "due_date": "2026-10-01"
            }
        }
    }


# ── Update ─────────────────────────────────────────────────────────

class OnboardingTaskUpdate(BaseModel):
    """Payload for updating a task's status."""

    status: TaskStatus = Field(
        ...,
        description="New status for the onboarding task.",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "status": "Completed"
            }
        }
    }


# ── Response ───────────────────────────────────────────────────────

class OnboardingTaskResponse(BaseModel):
    """Public representation of an onboarding_task row."""

    id: UUID
    candidate_id: UUID
    assigned_user_id: UUID
    task_name: str
    category: TaskCategory
    due_date: date
    status: TaskStatus
    completion_date: date | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "assigned_user_id": "987e6543-e21b-12d3-a456-426614174111",
                "task_name": "Setup email and Slack accounts",
                "category": "IT",
                "due_date": "2026-10-01",
                "status": "Completed",
                "completion_date": "2026-09-28",
                "created_at": "2026-08-28T10:00:00Z",
                "updated_at": "2026-09-28T10:00:00Z"
            }
        }
    }


class OnboardingProgressResponse(BaseModel):
    """Summary of a candidate's onboarding progress."""

    candidate_id: UUID
    total_tasks: int
    completed_tasks: int
    completion_percentage: float = Field(
        ..., ge=0, le=100,
        description="Percentage of tasks completed.",
    )
    all_completed: bool = Field(
        ...,
        description="True if every task is marked Completed.",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "total_tasks": 3,
                "completed_tasks": 3,
                "completion_percentage": 100.0,
                "all_completed": True
            }
        }
    }
