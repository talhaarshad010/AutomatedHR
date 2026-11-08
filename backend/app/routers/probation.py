"""
Probation Review API.

Endpoint: PATCH /probation/{id}/review
Role-based field restrictions — managers submit manager_feedback,
HR submits hr_feedback and final_status.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status

from ..core.auth import get_current_user
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..services import email_center
from ..services.change_log import ChangeTracker
from ..schemas.probation import (
    ProbationCreate,
    ProbationResponse,
    ProbationReviewUpdate,
    ProbationStatus,
)

router = APIRouter(prefix="/post-hiring/probation", tags=["Probation"])

_OUTCOME_TEMPLATES = {"Confirmed": "probation_confirmed", "Extended": "probation_extended", "Terminated": "probation_terminated"}


# ── Create probation ──────────────────────────────────────────────

@router.post("", response_model=ProbationResponse, status_code=status.HTTP_201_CREATED)
async def create_probation(
    payload: ProbationCreate,
    _current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Create a probation record for an employee."""
    sb = get_supabase_admin()

    prob_data = {
        "employee_id": str(payload.employee_id),
        "start_date": payload.start_date.isoformat(),
        "end_date": payload.end_date.isoformat(),
        "final_status": ProbationStatus.PENDING.value,
    }

    result = sb.table("probation").insert(prob_data).execute()
    return result.data[0]


# ── List probations ───────────────────────────────────────────────

@router.get("", response_model=list[ProbationResponse])
async def list_probations(
    employee_id: UUID | None = None,
    status_filter: ProbationStatus | None = None,
    _current_user: CurrentUser = Depends(get_current_user),
) -> list[dict]:
    """List probation records, optionally filtered."""
    sb = get_supabase_admin()
    query = sb.table("probation").select("*").order("created_at", desc=True)

    if employee_id:
        query = query.eq("employee_id", str(employee_id))
    if status_filter:
        query = query.eq("final_status", status_filter.value)

    result = query.execute()
    return result.data


# ── Review probation ──────────────────────────────────────────────

@router.patch("/{probation_id}/review", response_model=ProbationResponse)
async def review_probation(
    probation_id: UUID,
    payload: ProbationReviewUpdate,
    background_tasks: BackgroundTasks,
    response: Response,
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    """Submit a probation review.

    **Role restrictions:**
    - ``Hiring Manager`` may only update ``manager_feedback``.
    - ``HR Admin`` may update ``hr_feedback`` **and** ``final_status``.
    """
    update_data: dict = {}

    if current_user.role == UserRole.HIRING_MANAGER:
        # Managers can only set manager_feedback
        if payload.manager_feedback is not None:
            update_data["manager_feedback"] = payload.manager_feedback
        if payload.final_status is not None or payload.hr_feedback is not None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Hiring Managers may only submit manager_feedback.",
            )

    elif current_user.role == UserRole.HR_ADMIN:
        if payload.hr_feedback is not None:
            update_data["hr_feedback"] = payload.hr_feedback
        if payload.final_status is not None:
            update_data["final_status"] = payload.final_status.value
        if payload.manager_feedback is not None:
            update_data["manager_feedback"] = payload.manager_feedback

    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only HR Admins and Hiring Managers may review probations.",
        )

    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields to update.",
        )

    sb = get_supabase_admin()
    tracker = ChangeTracker("Updated probation review", current_user)
    tracker.capture("probation", probation_id)
    previous = sb.table("probation").select("final_status").eq("id", str(probation_id)).limit(1).execute().data
    result = (
        sb.table("probation")
        .update(update_data)
        .eq("id", str(probation_id))
        .execute()
    )

    if not result.data:
        raise HTTPException(status_code=404, detail="Probation record not found.")

    tracker.commit(response)
    outcome = update_data.get("final_status")
    if outcome in _OUTCOME_TEMPLATES and (not previous or previous[0]["final_status"] != outcome):
        emp = sb.table("employee").select("employee_id, designation, department, candidate(first_name, last_name, email)").eq(
            "id", result.data[0]["employee_id"]).single().execute().data
        cand = emp["candidate"]
        background_tasks.add_task(
            email_center.trigger, _OUTCOME_TEMPLATES[outcome], to_email=cand["email"],
            to_name=f"{cand['first_name']} {cand['last_name']}".strip(),
            context={"designation": emp["designation"], "department": emp["department"], "employee_code": emp["employee_id"],
                     "probation_end": result.data[0]["end_date"], "hr_feedback": result.data[0].get("hr_feedback") or "",
                     "manager_feedback": result.data[0].get("manager_feedback") or ""},
            related_type="probation", related_id=result.data[0]["id"],
        )

    return result.data[0]
