"""
Post-Hiring API Router — core endpoints.

All endpoints under `/api/v1/post-hiring/` are registered here.
Authentication is enforced per-endpoint using FastAPI `Depends()`.
"""

from fastapi import APIRouter, Depends

from ..core.auth import get_current_user
from ..schemas.auth import CurrentUser

router = APIRouter(
    prefix="/post-hiring",
    tags=["Post-Hiring"],
)


# ── Health check (public) ─────────────────────────────────────────

@router.get("/health")
async def health_check() -> dict[str, str]:
    """Unauthenticated liveness probe for the Post-Hiring module."""
    return {"status": "ok", "module": "post-hiring"}


# ── Protected: any authenticated user ─────────────────────────────

@router.get("/me")
async def get_my_profile(
    current_user: CurrentUser = Depends(get_current_user),
) -> dict[str, str]:
    """Return the authenticated user's identity and role.

    Useful for the frontend to resolve what UI sections to show.
    """
    return {
        "user_id": str(current_user.user_id),
        "email": current_user.email,
        "role": current_user.role.value,
    }
