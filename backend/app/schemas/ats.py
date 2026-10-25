"""
Request schemas for the ATS (pre-hire) side of Recruito: profiles, jobs,
applications, interview rounds, scoring settings and the career coach.
Responses are returned as plain dicts mirroring the database rows.
"""

from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


# ── Enums ─────────────────────────────────────────────────────────

class JobStatus(str, Enum):
    DRAFT = "Draft"
    PUBLISHED = "Published"
    CLOSED = "Closed"


class ApplicationStatus(str, Enum):
    APPLIED = "Applied"
    SCREENING = "Screening"
    HR_ROUND = "HR_Round"
    TECHNICAL_ROUND = "Technical_Round"
    CEO_ROUND = "CEO_Round"
    FINALIST = "Finalist"
    OFFERED = "Offered"
    HIRED = "Hired"
    REJECTED = "Rejected"
    WITHDRAWN = "Withdrawn"


class RoundType(str, Enum):
    HR = "HR"
    TECHNICAL = "Technical"
    CEO = "CEO"


class RoundStatus(str, Enum):
    SCHEDULED = "Scheduled"
    COMPLETED = "Completed"
    CANCELLED = "Cancelled"


# ── Profile ───────────────────────────────────────────────────────

class ProfileUpdate(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=200)
    cnic: str | None = Field(None, max_length=20)
    phone: str | None = Field(None, max_length=30)
    headline: str | None = Field(None, max_length=200)
    location: str | None = Field(None, max_length=150)
    links: dict[str, str] | None = None
    skills: list[str] | None = None


# ── Jobs ──────────────────────────────────────────────────────────

class CustomQuestion(BaseModel):
    id: str = Field(..., min_length=1, max_length=50)
    question: str = Field(..., min_length=3, max_length=500)
    required: bool = False


class JobBase(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    department: str | None = Field(None, max_length=100)
    location: str | None = Field(None, max_length=150)
    work_mode: str = Field("Onsite", pattern="^(Onsite|Remote|Hybrid)$")
    employment_type: str = Field("Full-Time", max_length=20)
    salary_min: float | None = Field(None, ge=0)
    salary_max: float | None = Field(None, ge=0)
    description: str = ""
    requirements: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    min_years: int = Field(0, ge=0, le=50)
    degree: str | None = Field(None, pattern="^(High School|Bachelor|Master|PhD)$")
    custom_questions: list[CustomQuestion] = Field(default_factory=list)

    @field_validator("skills", "requirements")
    @classmethod
    def _strip_items(cls, values: list[str]) -> list[str]:
        seen: dict[str, str] = {}
        for v in values:
            v = v.strip()
            if v:
                seen.setdefault(v.lower(), v)
        return list(seen.values())

    @model_validator(mode="after")
    def _salary_range(self) -> "JobBase":
        if self.salary_min is not None and self.salary_max is not None and self.salary_max < self.salary_min:
            raise ValueError("salary_max must be greater than or equal to salary_min.")
        return self


class JobCreate(JobBase):
    publish: bool = False


class JobUpdate(BaseModel):
    title: str | None = Field(None, min_length=2, max_length=200)
    department: str | None = None
    location: str | None = None
    work_mode: str | None = Field(None, pattern="^(Onsite|Remote|Hybrid)$")
    employment_type: str | None = None
    salary_min: float | None = Field(None, ge=0)
    salary_max: float | None = Field(None, ge=0)
    description: str | None = None
    requirements: list[str] | None = None
    skills: list[str] | None = None
    min_years: int | None = Field(None, ge=0, le=50)
    degree: str | None = Field(None, pattern="^(High School|Bachelor|Master|PhD)$")
    custom_questions: list[CustomQuestion] | None = None


class JobDraftAnalysis(BaseModel):
    title: str = ""
    description: str = ""
    requirements: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    min_years: int | None = None
    degree: str | None = None


# ── Applications ──────────────────────────────────────────────────

class ApplicationStatusUpdate(BaseModel):
    status: ApplicationStatus
    reason: str | None = Field(None, max_length=1000)


class ScoreOverride(BaseModel):
    override_score: float = Field(..., ge=0, le=100)
    reason: str | None = Field(None, max_length=1000)


class ApplicationOfferCreate(BaseModel):
    salary: float = Field(..., gt=0)
    joining_date: date
    expiry_date: date
    designation: str | None = Field(None, max_length=150)
    department: str | None = Field(None, max_length=100)


# ── Interviews ────────────────────────────────────────────────────

class InterviewCreate(BaseModel):
    application_id: UUID
    round_type: RoundType
    scheduled_at: datetime
    duration_minutes: int = Field(45, gt=0, le=480)
    interviewer_name: str | None = Field(None, max_length=150)
    meeting_link: str | None = Field(None, max_length=500)
    notes: str | None = Field(None, max_length=2000)


class InterviewUpdate(BaseModel):
    scheduled_at: datetime | None = None
    duration_minutes: int | None = Field(None, gt=0, le=480)
    interviewer_name: str | None = Field(None, max_length=150)
    meeting_link: str | None = Field(None, max_length=500)
    notes: str | None = Field(None, max_length=2000)
    status: RoundStatus | None = None


class TranscriptAnalysisRequest(BaseModel):
    transcript: str = Field(..., min_length=50, max_length=100_000)


class ManualRoundScore(BaseModel):
    score: float = Field(..., ge=0, le=10)
    notes: str | None = Field(None, max_length=4000)


# ── Admin settings ────────────────────────────────────────────────

class ScoringWeights(BaseModel):
    skills: float = Field(..., ge=0, le=1)
    experience_context: float = Field(..., ge=0, le=1)
    years: float = Field(..., ge=0, le=1)
    education: float = Field(..., ge=0, le=1)

    @model_validator(mode="after")
    def _not_all_zero(self) -> "ScoringWeights":
        if self.skills + self.experience_context + self.years + self.education <= 0:
            raise ValueError("At least one weight must be greater than zero.")
        return self

    def normalised(self) -> dict[str, float]:
        raw = self.model_dump()
        total = sum(raw.values())
        return {k: round(v / total, 4) for k, v in raw.items()}


class SettingsUpdate(BaseModel):
    weights: ScoringWeights | None = None
    resume_weight: float | None = Field(None, ge=0, le=1)
    promotion_threshold: int | None = Field(None, ge=0, le=100)
    auto_email: bool | None = None
    model_version: str | None = Field(None, max_length=20)


# ── Career coach ──────────────────────────────────────────────────

class CareerRewriteRequest(BaseModel):
    target_title: str = Field(..., min_length=2, max_length=150)


class CareerSkillGapRequest(BaseModel):
    job_id: UUID | None = None
    target_title: str | None = Field(None, max_length=150)
    required_skills: list[str] = Field(default_factory=list)


class ChatTurn(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., max_length=8000)


class CareerChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=40)


def as_jsonable(model: BaseModel) -> dict[str, Any]:
    """Dump a model with dates/UUIDs as strings (for Supabase inserts)."""
    return model.model_dump(mode="json", exclude_unset=True)
