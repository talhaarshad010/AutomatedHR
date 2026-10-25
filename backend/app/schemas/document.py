"""
Pydantic schemas for the `document_verification` table.

Handles candidate-uploaded documents and HR verification workflow.
"""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field


# ── Enums ──────────────────────────────────────────────────────────

class DocumentType(str, Enum):
    CNIC = "CNIC"
    RESUME = "Resume"
    DEGREE = "Degree"
    OTHER = "Other"


class VerificationStatus(str, Enum):
    PENDING = "Pending"
    VERIFIED = "Verified"
    REJECTED = "Rejected"


# ── Create ─────────────────────────────────────────────────────────

class DocumentVerificationCreate(BaseModel):
    """Payload when a candidate uploads a new document."""

    candidate_id: UUID = Field(
        ...,
        description="FK to the candidate table.",
    )
    document_type: DocumentType = Field(
        ...,
        description="Type of document being uploaded.",
    )
    file_url: str = Field(
        ..., min_length=1,
        description="Supabase Storage path for the uploaded file.",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "document_type": "CNIC",
                "file_url": "documents/123e4567-e89b-12d3-a456-426614174000/cnic.pdf"
            }
        }
    }


# ── Update (HR review) ─────────────────────────────────────────────

class DocumentVerificationUpdate(BaseModel):
    """Payload for HR to approve or reject a document."""

    verification_status: VerificationStatus = Field(
        ...,
        description="New verification status.",
    )
    hr_remarks: str | None = Field(
        default=None, max_length=500,
        description="Optional remarks from the HR reviewer.",
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "verification_status": "Verified",
                "hr_remarks": "Looks good."
            }
        }
    }


# ── Response ───────────────────────────────────────────────────────

class DocumentVerificationResponse(BaseModel):
    """Public representation of a document_verification row."""

    id: UUID
    candidate_id: UUID
    document_type: DocumentType
    file_url: str
    verification_status: VerificationStatus
    hr_remarks: str | None = None
    candidate_name: str | None = None
    candidate_email: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": "a1b2c3d4-1234-5678-9101-abcdefabcdef",
                "candidate_id": "123e4567-e89b-12d3-a456-426614174000",
                "document_type": "CNIC",
                "file_url": "documents/123e4567-e89b-12d3-a456-426614174000/cnic.pdf",
                "verification_status": "Verified",
                "hr_remarks": "Looks good.",
                "created_at": "2026-08-28T10:00:00Z",
                "updated_at": "2026-08-28T10:00:00Z"
            }
        }
    }
