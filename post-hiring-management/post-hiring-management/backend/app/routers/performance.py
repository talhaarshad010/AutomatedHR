"""
Endpoints for Employee Performance Management.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from uuid import UUID
from datetime import datetime

from ..core.auth import get_current_user
from ..schemas.auth import CurrentUser
from ..core.supabase_client import get_supabase_admin
from app.schemas.performance import (
    PerformanceReviewCreate,
    PerformanceReviewUpdate,
    PerformanceReviewEmployeeFeedback,
    PerformanceReviewResponse,
    ReviewStatus,
)

router = APIRouter(prefix="/performance-reviews", tags=["Performance"])


@router.post("", response_model=PerformanceReviewResponse, status_code=status.HTTP_201_CREATED)
async def create_performance_review(
    payload: PerformanceReviewCreate,
    current_user: CurrentUser = Depends(get_current_user),
    sb=Depends(get_supabase_admin),
):
    """HR or Manager creates a new performance review."""
    if current_user.role not in ["HR Admin", "Hiring Manager"]:
        raise HTTPException(status_code=403, detail="Not authorized to create performance reviews.")

    data = payload.model_dump(exclude_unset=True)
    data["reviewer_id"] = str(current_user.id)
    data["employee_id"] = str(data["employee_id"])
    data["review_period_start"] = data["review_period_start"].isoformat()
    data["review_period_end"] = data["review_period_end"].isoformat()

    res = sb.table("performance_review").insert(data).execute()
    if not res.data:
        raise HTTPException(status_code=400, detail="Failed to create review.")

    return res.data[0]


@router.get("", response_model=list[PerformanceReviewResponse])
async def list_performance_reviews(
    employee_id: UUID | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    sb=Depends(get_supabase_admin),
):
    """List performance reviews. HR gets all, Manager gets their reports, Employee gets their own."""
    query = sb.table("performance_review").select("*").order("created_at", desc=True)

    if current_user.role == "Employee":
        # First, find their employee_id
        emp_res = sb.table("employee").select("id").eq("candidate_id", str(current_user.id)).execute()
        if not emp_res.data:
            return []
        query = query.eq("employee_id", emp_res.data[0]["id"])
    elif employee_id:
        query = query.eq("employee_id", str(employee_id))

    res = query.execute()
    return res.data


@router.get("/{id}", response_model=PerformanceReviewResponse)
async def get_performance_review(
    id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    sb=Depends(get_supabase_admin),
):
    res = sb.table("performance_review").select("*").eq("id", str(id)).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Review not found.")
    
    review = res.data[0]

    # Role checks
    if current_user.role == "Employee":
        emp_res = sb.table("employee").select("candidate_id").eq("id", review["employee_id"]).execute()
        if not emp_res.data or str(emp_res.data[0]["candidate_id"]) != str(current_user.id):
            raise HTTPException(status_code=403, detail="Not authorized to view this review.")

    return review


@router.patch("/{id}", response_model=PerformanceReviewResponse)
async def update_performance_review(
    id: UUID,
    payload: PerformanceReviewUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    sb=Depends(get_supabase_admin),
):
    """Update a draft performance review."""
    if current_user.role not in ["HR Admin", "Hiring Manager"]:
        raise HTTPException(status_code=403, detail="Not authorized to update reviews.")

    # Check if review is draft
    existing = sb.table("performance_review").select("status", "reviewer_id").eq("id", str(id)).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="Review not found.")
    if existing.data[0]["status"] != ReviewStatus.DRAFT:
        raise HTTPException(status_code=400, detail="Only Draft reviews can be updated.")

    data = payload.model_dump(exclude_unset=True)
    if "review_period_start" in data:
        data["review_period_start"] = data["review_period_start"].isoformat()
    if "review_period_end" in data:
        data["review_period_end"] = data["review_period_end"].isoformat()
    data["updated_at"] = datetime.utcnow().isoformat()

    res = sb.table("performance_review").update(data).eq("id", str(id)).execute()
    return res.data[0]


@router.post("/{id}/submit", response_model=PerformanceReviewResponse)
async def submit_performance_review(
    id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    sb=Depends(get_supabase_admin),
):
    """Submit a performance review, locking manager feedback."""
    if current_user.role not in ["HR Admin", "Hiring Manager"]:
        raise HTTPException(status_code=403, detail="Not authorized.")

    res = sb.table("performance_review").update({"status": ReviewStatus.SUBMITTED, "updated_at": datetime.utcnow().isoformat()}).eq("id", str(id)).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Review not found.")
    return res.data[0]


@router.patch("/{id}/employee-feedback", response_model=PerformanceReviewResponse)
async def provide_employee_feedback(
    id: UUID,
    payload: PerformanceReviewEmployeeFeedback,
    current_user: CurrentUser = Depends(get_current_user),
    sb=Depends(get_supabase_admin),
):
    """Employee provides feedback on their submitted review."""
    if current_user.role != "Employee":
        raise HTTPException(status_code=403, detail="Only the employee can provide feedback.")

    existing = sb.table("performance_review").select("status", "employee_id").eq("id", str(id)).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="Review not found.")
    
    emp_res = sb.table("employee").select("candidate_id").eq("id", existing.data[0]["employee_id"]).execute()
    if not emp_res.data or str(emp_res.data[0]["candidate_id"]) != str(current_user.id):
        raise HTTPException(status_code=403, detail="Not authorized.")
        
    if existing.data[0]["status"] not in [ReviewStatus.SUBMITTED, ReviewStatus.ACKNOWLEDGED]:
        raise HTTPException(status_code=400, detail="Cannot provide feedback on this review yet.")

    res = sb.table("performance_review").update({
        "employee_feedback": payload.employee_feedback,
        "updated_at": datetime.utcnow().isoformat()
    }).eq("id", str(id)).execute()
    return res.data[0]


@router.post("/{id}/acknowledge", response_model=PerformanceReviewResponse)
async def acknowledge_performance_review(
    id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    sb=Depends(get_supabase_admin),
):
    """Employee acknowledges the review."""
    if current_user.role != "Employee":
        raise HTTPException(status_code=403, detail="Only the employee can acknowledge.")

    existing = sb.table("performance_review").select("status", "employee_id").eq("id", str(id)).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="Review not found.")
    
    emp_res = sb.table("employee").select("candidate_id").eq("id", existing.data[0]["employee_id"]).execute()
    if not emp_res.data or str(emp_res.data[0]["candidate_id"]) != str(current_user.id):
        raise HTTPException(status_code=403, detail="Not authorized.")

    res = sb.table("performance_review").update({
        "status": ReviewStatus.ACKNOWLEDGED,
        "updated_at": datetime.utcnow().isoformat()
    }).eq("id", str(id)).execute()
    return res.data[0]
