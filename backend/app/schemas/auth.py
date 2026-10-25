"""
Pydantic schemas for authenticated user context.

`CurrentUser` is the object every auth dependency resolves to — it is
injected into route handlers via `Depends()`.
"""

from uuid import UUID

from pydantic import BaseModel, EmailStr

from ..core.roles import UserRole


class CurrentUser(BaseModel):
    """Represents the authenticated user extracted from a Supabase JWT."""

    user_id: UUID
    email: str
    role: UserRole
    full_name: str | None = None
