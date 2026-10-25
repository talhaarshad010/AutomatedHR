from fastapi import APIRouter, Depends, HTTPException, status
from uuid import UUID

from ..core.auth import get_current_user, RoleChecker
from ..core.roles import UserRole
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser
from ..schemas.candidate import CandidateCreate, CandidateUpdate, CandidateResponse

router = APIRouter(prefix="/post-hiring/candidates", tags=["Candidates"])

# Only HR Admins and Hiring Managers can manage candidates
_allow_hr_or_manager = RoleChecker([UserRole.HR_ADMIN, UserRole.HIRING_MANAGER])


@router.get("", response_model=list[CandidateResponse])
async def list_candidates(
    current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> list[dict]:
    """List all candidates."""
    sb = get_supabase_admin()
    result = sb.table("candidate").select("*").order("created_at", desc=True).execute()
    return result.data


@router.post("", response_model=CandidateResponse, status_code=status.HTTP_201_CREATED)
async def create_candidate(
    payload: CandidateCreate,
    current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> dict:
    """Manually create a candidate."""
    sb = get_supabase_admin()
    
    # Check if email exists
    existing = sb.table("candidate").select("id").eq("email", payload.email).execute()
    if existing.data:
        raise HTTPException(status_code=400, detail="A candidate with this email already exists.")

    data = payload.model_dump(exclude_unset=True)
    result = sb.table("candidate").insert(data).execute()
    
    if not result.data:
        raise HTTPException(status_code=500, detail="Failed to create candidate.")
    
    return result.data[0]


@router.patch("/{candidate_id}", response_model=CandidateResponse)
async def update_candidate(
    candidate_id: UUID,
    payload: CandidateUpdate,
    current_user: CurrentUser = Depends(_allow_hr_or_manager),
) -> dict:
    """Update candidate details."""
    sb = get_supabase_admin()
    
    data = payload.model_dump(exclude_unset=True)
    if not data:
        raise HTTPException(status_code=400, detail="No fields provided to update.")
        
    result = sb.table("candidate").update(data).eq("id", str(candidate_id)).execute()
    
    if not result.data:
        raise HTTPException(status_code=404, detail="Candidate not found.")
        
    return result.data[0]
