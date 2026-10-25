"""
Endpoints for Employee Performance Management.

HR Admins / Hiring Managers draft and submit reviews; employees read their
own, add feedback and acknowledge.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from ..core.auth import get_current_user, require_recruiter
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..schemas.performance import (
    PerformanceReviewCreate,
    PerformanceReviewEmployeeFeedback,
    PerformanceReviewResponse,
    PerformanceReviewUpdate,
    ReviewStatus,
)
from ..services.ats_common import employee_id_for_user, is_staff
from ..services.notifications import notify_user

router = APIRouter(prefix="/performance-reviews", tags=["Performance"])


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _get_review(review_id: UUID) -> dict:
    rows = get_supabase_admin().table("performance_review").select("*").eq("id", str(review_id)).limit(1).execute().data
    if not rows:
        raise HTTPException(status_code=404, detail="Review not found.")
    return rows[0]


def _assert_can_view(review: dict, user: CurrentUser) -> None:
    if is_staff(user):
        return
    if employee_id_for_user(user) != review["employee_id"]:
        raise HTTPException(status_code=404, detail="Review not found.")


def _employee_user_id(employee_id: str) -> str | None:
    sb = get_supabase_admin()
    emp = sb.table("employee").select("candidate_id").eq("id", employee_id).limit(1).execute().data
    if not emp:
        return None
    cand = sb.table("candidate").select("user_id").eq("id", emp[0]["candidate_id"]).limit(1).execute().data
    return cand[0]["user_id"] if cand else None


@router.post("", response_model=PerformanceReviewResponse, status_code=status.HTTP_201_CREATED)
async def create_performance_review(
    payload: PerformanceReviewCreate,
    current_user: CurrentUser = Depends(require_recruiter),
):
    """HR or Manager creates a new (draft) performance review."""
    if payload.review_period_end < payload.review_period_start:
        raise HTTPException(status_code=422, detail="Review period end must be after the start.")
    data = payload.model_dump(mode="json", exclude_unset=True)
    data["reviewer_id"] = str(current_user.user_id)
    res = get_supabase_admin().table("performance_review").insert(data).execute()
    if not res.data:
        raise HTTPException(status_code=400, detail="Failed to create review.")
    return res.data[0]


@router.get("", response_model=list[PerformanceReviewResponse])
async def list_performance_reviews(
    employee_id: UUID | None = None,
    current_user: CurrentUser = Depends(get_current_user),
):
    """HR/managers see all (optionally per employee); employees see their own submitted reviews."""
    query = get_supabase_admin().table("performance_review").select("*").order("created_at", desc=True)
    if not is_staff(current_user):
        own = employee_id_for_user(current_user)
        if not own:
            return []
        query = query.eq("employee_id", own).neq("status", ReviewStatus.DRAFT.value)
    elif employee_id:
        query = query.eq("employee_id", str(employee_id))
    return query.execute().data


@router.get("/{id}", response_model=PerformanceReviewResponse)
async def get_performance_review(id: UUID, current_user: CurrentUser = Depends(get_current_user)):
    review = _get_review(id)
    _assert_can_view(review, current_user)
    return review


@router.patch("/{id}", response_model=PerformanceReviewResponse)
async def update_performance_review(
    id: UUID,
    payload: PerformanceReviewUpdate,
    _user: CurrentUser = Depends(require_recruiter),
):
    """Update a draft performance review."""
    review = _get_review(id)
    if review["status"] != ReviewStatus.DRAFT.value:
        raise HTTPException(status_code=400, detail="Only Draft reviews can be updated.")
    data = payload.model_dump(mode="json", exclude_unset=True)
    data["updated_at"] = _now()
    return get_supabase_admin().table("performance_review").update(data).eq("id", str(id)).execute().data[0]


@router.post("/{id}/submit", response_model=PerformanceReviewResponse)
async def submit_performance_review(id: UUID, _user: CurrentUser = Depends(require_recruiter)):
    """Submit a review to the employee, locking manager feedback."""
    review = _get_review(id)
    if review["status"] != ReviewStatus.DRAFT.value:
        raise HTTPException(status_code=400, detail="This review has already been submitted.")
    updated = get_supabase_admin().table("performance_review").update(
        {"status": ReviewStatus.SUBMITTED.value, "updated_at": _now()}
    ).eq("id", str(id)).execute().data[0]
    user_id = _employee_user_id(review["employee_id"])
    if user_id:
        notify_user(user_id, "performance_review", "New performance review",
                    f"Your {review['review_type']} review is ready to read and acknowledge.",
                    entity_type="performance_review", entity_id=review["id"])
    return updated


@router.patch("/{id}/employee-feedback", response_model=PerformanceReviewResponse)
async def provide_employee_feedback(
    id: UUID,
    payload: PerformanceReviewEmployeeFeedback,
    current_user: CurrentUser = Depends(get_current_user),
):
    """Employee provides feedback on their submitted review."""
    review = _get_review(id)
    if employee_id_for_user(current_user) != review["employee_id"]:
        raise HTTPException(status_code=403, detail="Only the reviewed employee can add feedback.")
    if review["status"] not in (ReviewStatus.SUBMITTED.value, ReviewStatus.ACKNOWLEDGED.value):
        raise HTTPException(status_code=400, detail="Cannot provide feedback on this review yet.")
    return get_supabase_admin().table("performance_review").update(
        {"employee_feedback": payload.employee_feedback, "updated_at": _now()}
    ).eq("id", str(id)).execute().data[0]


@router.post("/{id}/acknowledge", response_model=PerformanceReviewResponse)
async def acknowledge_performance_review(id: UUID, current_user: CurrentUser = Depends(get_current_user)):
    """Employee acknowledges the review."""
    review = _get_review(id)
    if employee_id_for_user(current_user) != review["employee_id"]:
        raise HTTPException(status_code=403, detail="Only the reviewed employee can acknowledge.")
    if review["status"] != ReviewStatus.SUBMITTED.value:
        raise HTTPException(status_code=400, detail="Only submitted reviews can be acknowledged.")
    return get_supabase_admin().table("performance_review").update(
        {"status": ReviewStatus.ACKNOWLEDGED.value, "updated_at": _now()}
    ).eq("id", str(id)).execute().data[0]
