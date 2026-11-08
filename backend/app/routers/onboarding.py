"""
Onboarding Tasks API endpoints.

Endpoints:
  - GET   /onboarding-tasks        — list tasks (filterable)
  - POST  /onboarding-tasks        — create a task
  - PATCH /onboarding-tasks/{id}   — update status (with completion check)
"""

from __future__ import annotations

from datetime import date, timedelta
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status

from ..core.auth import RoleChecker
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..services import email_center
from ..services.change_log import ChangeTracker
from ..schemas.onboarding import (
    OnboardingProgressResponse,
    OnboardingTaskCreate,
    OnboardingTaskResponse,
    OnboardingTaskUpdate,
    TaskStatus,
)

router = APIRouter(prefix="/post-hiring/onboarding-tasks", tags=["Onboarding"])

_allow_hr_it_manager = RoleChecker(
    [UserRole.HR_ADMIN, UserRole.IT_ADMIN, UserRole.HIRING_MANAGER]
)


# ── List tasks ─────────────────────────────────────────────────────

@router.get("", response_model=list[OnboardingTaskResponse])
async def list_onboarding_tasks(
    candidate_id: UUID | None = None,
    assigned_user_id: UUID | None = None,
    status_filter: TaskStatus | None = None,
    _current_user: CurrentUser = Depends(_allow_hr_it_manager),
) -> list[dict]:
    """List onboarding tasks with optional filtering."""
    sb = get_supabase_admin()
    query = sb.table("onboarding_task").select("*").order("created_at", desc=True)

    if candidate_id:
        query = query.eq("candidate_id", str(candidate_id))
    if assigned_user_id:
        query = query.eq("assigned_user_id", str(assigned_user_id))
    if status_filter:
        query = query.eq("status", status_filter.value)

    result = query.execute()
    return result.data


# ── Create task ────────────────────────────────────────────────────

@router.post("", response_model=OnboardingTaskResponse, status_code=status.HTTP_201_CREATED)
async def create_onboarding_task(
    payload: OnboardingTaskCreate,
    _current_user: CurrentUser = Depends(_allow_hr_it_manager),
) -> dict:
    """Create a new onboarding task for a candidate."""
    sb = get_supabase_admin()

    task_data = {
        "candidate_id": str(payload.candidate_id),
        "assigned_user_id": str(payload.assigned_user_id),
        "task_name": payload.task_name,
        "category": payload.category.value,
        "due_date": payload.due_date.isoformat(),
        "status": TaskStatus.PENDING.value,
    }

    result = sb.table("onboarding_task").insert(task_data).execute()
    return result.data[0]


# ── Update task status ─────────────────────────────────────────────

@router.patch("/{task_id}", response_model=dict)
async def update_onboarding_task(
    task_id: UUID,
    payload: OnboardingTaskUpdate,
    background_tasks: BackgroundTasks,
    response: Response,
    current_user: CurrentUser = Depends(_allow_hr_it_manager),
) -> dict:
    """Update a task's status and check overall completion.

    Returns the updated task **plus** a ``progress`` object
    indicating whether all tasks for the candidate are completed.
    """
    sb = get_supabase_admin()

    tracker = ChangeTracker(f"Moved onboarding task to {payload.status.value}", current_user)
    tracker.capture("onboarding_task", task_id)
    employee_created = False
    update_data: dict = {"status": payload.status.value}

    # Set completion_date when marking Completed
    if payload.status == TaskStatus.COMPLETED:
        update_data["completion_date"] = date.today().isoformat()

    result = (
        sb.table("onboarding_task")
        .update(update_data)
        .eq("id", str(task_id))
        .execute()
    )

    if not result.data:
        raise HTTPException(status_code=404, detail="Onboarding task not found.")

    task = result.data[0]

    # ── Check overall progress ────────────────────────────────
    candidate_id = task["candidate_id"]
    all_tasks = (
        sb.table("onboarding_task")
        .select("id, status")
        .eq("candidate_id", candidate_id)
        .execute()
    )

    total = len(all_tasks.data)
    completed = sum(1 for t in all_tasks.data if t["status"] == TaskStatus.COMPLETED.value)
    pct = (completed / total * 100) if total > 0 else 0.0

    progress = OnboardingProgressResponse(
        candidate_id=candidate_id,
        total_tasks=total,
        completed_tasks=completed,
        completion_percentage=round(pct, 1),
        all_completed=(completed == total),
    )

    import uuid
    from ..schemas.employee import EmployeeStatus, EmploymentType

    # ── Employee Creation Engine (Core Automation) ────────────
    if completed == total and total > 0:
        # Check if employee already exists to prevent duplicates
        emp_check = sb.table("employee").select("id").eq("candidate_id", candidate_id).execute()
        if not emp_check.data:
            # Fetch candidate to get applied job/department
            cand_resp = sb.table("candidate").select("applied_job").eq("id", candidate_id).single().execute()
            department = "Engineering" # Fallback
            if cand_resp.data and cand_resp.data.get("applied_job"):
                # Simplistic mapping: if applied job has 'HR', dept is HR, etc.
                job = cand_resp.data["applied_job"].lower()
                if "hr" in job or "human" in job:
                    department = "Human Resources"
                elif "engineer" in job or "developer" in job:
                    department = "Engineering"
                elif "design" in job:
                    department = "Design"
                elif "product" in job:
                    department = "Product"
                else:
                    department = "General"
            
            emp_data = {
                "candidate_id": candidate_id,
                "department": department,
                "designation": cand_resp.data.get("applied_job", "Employee") if cand_resp.data else "Employee",
                "joining_date": date.today().isoformat(),
                "employment_type": EmploymentType.FULL_TIME.value,
                "status": EmployeeStatus.PROBATION.value,
            }
            # Prefer the accepted offer's terms over the heuristic mapping above
            accepted = sb.table("offer").select("designation, department, joining_date, salary").eq(
                "candidate_id", candidate_id).eq("status", "Accepted").order("created_at", desc=True).limit(1).execute().data
            if accepted:
                emp_data.update(designation=accepted[0]["designation"], department=accepted[0]["department"],
                                joining_date=accepted[0]["joining_date"], basic_salary=accepted[0]["salary"])
            try:
                sb.table("employee").insert(emp_data).execute()
            except Exception:
                # Unique violation on candidate_id: another request created the employee first.
                pass
            else:
                employee_created = True
                sb.table("candidate").update({"status": "Hired"}).eq("id", candidate_id).execute()
                _promote_to_employee(sb, candidate_id, background_tasks)

    # Completing the last task creates an employee and changes their login, which can't be rolled back here
    if not employee_created:
        tracker.commit(response)

    return {
        "task": task,
        "progress": progress.model_dump(),
    }


def _promote_to_employee(sb, candidate_id: str, background_tasks: BackgroundTasks) -> None:
    """Switch the linked login from the candidate portal to the employee portal."""
    row = sb.table("candidate").select("user_id, first_name, last_name, email").eq("id", candidate_id).single().execute().data
    if not row:
        return
    emp_row = sb.table("employee").select("employee_id, designation, department, joining_date").eq("candidate_id", candidate_id).single().execute().data
    background_tasks.add_task(
        email_center.trigger, "onboarding_welcome", to_email=row["email"],
        to_name=f"{row['first_name']} {row['last_name']}".strip(),
        context={"employee_code": emp_row["employee_id"], "designation": emp_row["designation"],
                 "department": emp_row["department"], "joining_date": emp_row["joining_date"]},
        related_type="candidate", related_id=candidate_id,
    )
    if not row.get("user_id"):
        return
    try:
        sb.auth.admin.update_user_by_id(row["user_id"], {"app_metadata": {"role": "employee"}})
    except Exception:  # noqa: BLE001 — the employee record exists; role can be fixed manually
        import logging
        logging.getLogger(__name__).exception("Could not promote user %s to employee", row["user_id"])
    emp = sb.table("employee").select("id, joining_date").eq("candidate_id", candidate_id).single().execute().data
    start = date.fromisoformat(emp["joining_date"])
    if not sb.table("probation").select("id").eq("employee_id", emp["id"]).limit(1).execute().data:
        sb.table("probation").insert({
            "employee_id": emp["id"], "start_date": start.isoformat(),
            "end_date": (start + timedelta(days=90)).isoformat(),
        }).execute()
    for leave_type, days in (("Annual", 14), ("Casual", 10), ("Sick", 8)):
        sb.table("leave_balance").upsert(
            {"employee_id": emp["id"], "leave_type": leave_type, "total_allocated": days, "used": 0, "remaining": days},
            on_conflict="employee_id,leave_type",
        ).execute()
