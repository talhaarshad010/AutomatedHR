"""
Authentication & RBAC dependencies for FastAPI.

Architecture
────────────
1. `get_current_user`      – decodes the Supabase JWT from the
                              `Authorization: Bearer <token>` header,
                              validates it, and returns a `CurrentUser`.
2. `RoleChecker`           – reusable callable dependency that restricts
                              access to one or more allowed roles.
3. `get_current_hr_admin`  – shortcut: current user **must** be HR Admin.
4. `get_current_hiring_manager` – shortcut: current user must be Hiring Manager.
5. `get_current_it_admin`  – shortcut: current user must be IT/Admin.
6. `get_current_employee`  – shortcut: current user must be Employee.

JWT Anatomy (Supabase)
──────────────────────
Supabase JWTs include:
  • `sub`              – the user's UUID
  • `email`            – the user's email
  • `aud`              – "authenticated"
  • `app_metadata`     – contains `{"role": "hr_admin"}` (set via dashboard
                          or migration; see `roles.py` docstring).
  • `exp`              – expiry timestamp

Tokens signed with asymmetric keys (ES256/RS256) are verified against the
project's JWKS endpoint; legacy HS256 tokens use the project's JWT secret.
"""

from __future__ import annotations

import ssl
from functools import lru_cache
from uuid import UUID

import certifi

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..schemas.auth import CurrentUser
from .config import settings
from .roles import UserRole

# ── Bearer scheme ──────────────────────────────────────────────────
# `auto_error=True` ensures FastAPI returns 403 if no header is sent.
_bearer_scheme = HTTPBearer(auto_error=True)


@lru_cache(maxsize=1)
def _jwks_client() -> jwt.PyJWKClient:
    # Use certifi's CA bundle: some Python installs (e.g. python.org macOS builds) ship without system certs.
    context = ssl.create_default_context(cafile=certifi.where())
    return jwt.PyJWKClient(settings.supabase_jwks_url, cache_keys=True, lifespan=3600, ssl_context=context)


def decode_supabase_token(token: str) -> dict:
    """Verify a Supabase access token and return its claims."""
    algorithm = jwt.get_unverified_header(token).get("alg", "HS256")
    if algorithm == "HS256":
        if not settings.supabase_jwt_secret:
            raise jwt.InvalidTokenError("HS256 token but no JWT secret configured.")
        key = settings.supabase_jwt_secret
    else:
        key = _jwks_client().get_signing_key_from_jwt(token).key
    return jwt.decode(token, key, algorithms=[algorithm], audience="authenticated")


# ── Base dependency ────────────────────────────────────────────────

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer_scheme),
) -> CurrentUser:
    """Decode and validate a Supabase JWT, returning a `CurrentUser`.

    Raises
    ------
    HTTPException 401
        Token is missing, expired, or structurally invalid.
    HTTPException 403
        Token is valid but has no recognised role.
    """
    token = credentials.credentials

    try:
        payload = decode_supabase_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired. Please re-authenticate.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.PyJWKClientConnectionError:
        # Couldn't reach Supabase for the signing keys: not the user's fault, so don't sign them out
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not verify your session right now. Please try again.",
        )
    except (jwt.InvalidTokenError, jwt.PyJWKClientError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # ── Extract claims ─────────────────────────────────────────
    user_id_raw: str | None = payload.get("sub")
    email: str | None = payload.get("email")

    if not user_id_raw or not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token payload is missing required claims.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # ── Resolve role from app_metadata ─────────────────────────
    app_metadata: dict = payload.get("app_metadata", {})
    role_value: str | None = app_metadata.get("role")

    if not role_value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No role assigned to this account. Contact your administrator.",
        )

    try:
        role = UserRole(role_value)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Unrecognised role '{role_value}'. Contact your administrator.",
        )

    user_metadata: dict = payload.get("user_metadata", {}) or {}

    return CurrentUser(
        user_id=UUID(user_id_raw),
        email=email,
        role=role,
        full_name=user_metadata.get("full_name"),
    )


# ── Generic role checker (reusable) ───────────────────────────────

class RoleChecker:
    """FastAPI dependency that restricts access to specific roles.

    Usage
    -----
    ```python
    allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])

    @router.get("/some-endpoint")
    async def handler(user: CurrentUser = Depends(allow_hr_or_manager)):
        ...
    ```
    """

    def __init__(self, allowed_roles: list[UserRole]) -> None:
        self.allowed_roles = allowed_roles

    async def __call__(
        self,
        current_user: CurrentUser = Depends(get_current_user),
    ) -> CurrentUser:
        if current_user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Access denied. Required role(s): "
                    f"{', '.join(r.value for r in self.allowed_roles)}. "
                    f"Your role: {current_user.role.value}."
                ),
            )
        return current_user


# ── Convenience shortcuts ─────────────────────────────────────────

async def get_current_hr_admin(
    current_user: CurrentUser = Depends(get_current_user),
) -> CurrentUser:
    """Restrict access to users with the **HR Admin** role."""
    if current_user.role != UserRole.HR_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This action requires HR Admin privileges.",
        )
    return current_user


async def get_current_hiring_manager(
    current_user: CurrentUser = Depends(get_current_user),
) -> CurrentUser:
    """Restrict access to users with the **Hiring Manager** role."""
    if current_user.role != UserRole.HIRING_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This action requires Hiring Manager privileges.",
        )
    return current_user


async def get_current_it_admin(
    current_user: CurrentUser = Depends(get_current_user),
) -> CurrentUser:
    """Restrict access to users with the **IT/Admin** role."""
    if current_user.role != UserRole.IT_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This action requires IT Admin privileges.",
        )
    return current_user


async def get_current_employee(
    current_user: CurrentUser = Depends(get_current_user),
) -> CurrentUser:
    """Restrict access to users with the **Employee** role."""
    if current_user.role != UserRole.EMPLOYEE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This action requires Employee privileges.",
        )
    return current_user


# ── Recruiting shortcuts ──────────────────────────────────────────

#: HR Admin, Hiring Manager and IT/Admin — anyone working the ATS.
require_staff = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER, UserRole.IT_ADMIN])

#: HR Admin and Hiring Manager — can move candidates through the pipeline.
require_recruiter = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])

#: Candidates only.
require_candidate = RoleChecker([UserRole.CANDIDATE])
