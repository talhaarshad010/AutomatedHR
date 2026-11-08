"""
Employee Directory API.

Endpoint: GET /directory
Joins employee + candidate tables for name/email.
Supports search, department filter, and pagination.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from ..core.auth import RoleChecker
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..services.ats_common import redact_pay

router = APIRouter(prefix="/post-hiring/directory", tags=["Directory"])

_allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])


@router.get("")
async def list_employees(
    search: str | None = Query(None, description="Search by name or email"),
    department: str | None = Query(None, description="Filter by department"),
    limit: int = Query(20, ge=1, le=500, description="Page size"),
    offset: int = Query(0, ge=0, description="Page offset"),
    _current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> dict:
    """Return a paginated list of employees with joined candidate data.

    Uses ``employee`` ← join → ``candidate`` to fetch PII fields
    (name, email) without duplication.
    """
    sb = get_supabase_admin()

    # Supabase PostgREST supports embedded resources via FK relationships
    query = (
        sb.table("employee")
        .select("*, candidate(*)", count="exact")
        .order("created_at", desc=True)
        .range(offset, offset + limit - 1)
    )

    if department:
        query = query.eq("department", department)

    result = query.execute()

    employees = result.data

    # Client-side name search (PostgREST can't search across joined tables easily)
    if search:
        search_lower = search.lower()
        employees = [
            emp for emp in employees
            if emp.get("candidate") and (
                search_lower in emp["candidate"].get("first_name", "").lower()
                or search_lower in emp["candidate"].get("last_name", "").lower()
                or search_lower in emp["candidate"].get("email", "").lower()
                or search_lower in emp.get("employee_id", "").lower()
            )
        ]

    # Flatten PII for the UI (single source of truth stays the candidate row)
    for emp in employees:
        cand = emp.get("candidate") or {}
        emp["first_name"] = cand.get("first_name")
        emp["last_name"] = cand.get("last_name")
        emp["email"] = cand.get("email")
        emp["phone"] = cand.get("phone")
        redact_pay(emp, _current_user)

    return {
        "employees": employees,
        "total": result.count or len(employees),
        "limit": limit,
        "offset": offset,
    }
