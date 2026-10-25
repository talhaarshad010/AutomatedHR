import time

import jwt
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.core import auth
from app.core.config import settings
from app.core.roles import UserRole


SECRET = "unit-test-secret-that-is-long-enough-for-hs256"


@pytest.fixture(autouse=True)
def _hs256_secret(monkeypatch):
    monkeypatch.setattr(settings, "supabase_jwt_secret", SECRET)


def _token(role="hr_admin", exp_offset=3600, **extra):
    payload = {"sub": "11111111-1111-1111-1111-111111111111", "email": "hr@test.local", "aud": "authenticated",
               "exp": int(time.time()) + exp_offset, "app_metadata": {"role": role},
               "user_metadata": {"full_name": "Test User"}, **extra}
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=jwt.encode(payload, SECRET, algorithm="HS256"))


async def test_valid_token_resolves_user():
    user = await auth.get_current_user(_token("candidate"))
    assert user.role == UserRole.CANDIDATE and user.full_name == "Test User"


async def test_expired_token_rejected():
    with pytest.raises(HTTPException) as exc:
        await auth.get_current_user(_token(exp_offset=-10))
    assert exc.value.status_code == 401


async def test_unknown_role_rejected():
    with pytest.raises(HTTPException) as exc:
        await auth.get_current_user(_token("superuser"))
    assert exc.value.status_code == 403


async def test_role_checker_blocks_candidate_from_staff_routes():
    candidate = await auth.get_current_user(_token("candidate"))
    with pytest.raises(HTTPException) as exc:
        await auth.require_staff(candidate)
    assert exc.value.status_code == 403
    hr = await auth.get_current_user(_token("hr_admin"))
    assert await auth.require_recruiter(hr) is hr
