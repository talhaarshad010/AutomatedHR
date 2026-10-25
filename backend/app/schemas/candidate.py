"""
Read-only Pydantic schema for the existing `candidate` table.

This is the **Bridge Entity** — the single source of truth for all
candidate PII.  The `employee` table references it via a 1-to-1
foreign key; no PII is ever duplicated.
"""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr


class CandidateCreate(BaseModel):
    first_name: str
    last_name: str
    email: EmailStr
    phone: str | None = None
    applied_job: str | None = None

class CandidateUpdate(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    applied_job: str | None = None
    status: str | None = None

class CandidateResponse(BaseModel):
    """Public representation of a candidate row (read-only)."""

    id: UUID
    first_name: str
    last_name: str
    email: str  # read model: stored values are already validated on write
    phone: str | None = None
    resume_url: str | None = None
    applied_job: str | None = None
    status: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
