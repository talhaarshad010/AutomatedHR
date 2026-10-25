"""Candidate career coach: bullet rewriting, skill gaps and chat (Gemini)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from ..core.auth import require_candidate
from ..schemas.ats import CareerChatRequest, CareerRewriteRequest, CareerSkillGapRequest
from ..schemas.auth import CurrentUser
from ..services import gemini, scoring_service
from ..services.ats_common import get_job_or_404, get_profile

router = APIRouter(prefix="/career", tags=["Career Coach"])


def _resume_text(user: CurrentUser) -> tuple[str, dict[str, Any]]:
    profile = get_profile(str(user.user_id)) or {}
    text = profile.get("resume_text") or ""
    if not text.strip():
        raise HTTPException(status.HTTP_409_CONFLICT, "Upload a resume to your profile first.")
    return text, profile


def _ai(call, *args):
    try:
        return call(*args)
    except gemini.GeminiUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))


@router.post("/rewrite")
def rewrite(payload: CareerRewriteRequest, current_user: CurrentUser = Depends(require_candidate)) -> dict[str, Any]:
    text, _ = _resume_text(current_user)
    return _ai(gemini.rewrite_bullets, text, payload.target_title)


@router.post("/skill-gaps")
def skill_gaps(payload: CareerSkillGapRequest, current_user: CurrentUser = Depends(require_candidate)) -> dict[str, Any]:
    text, profile = _resume_text(current_user)
    title = payload.target_title or "the target role"
    required = list(payload.required_skills)
    if payload.job_id:
        job = get_job_or_404(str(payload.job_id))
        if job["status"] != "Published":
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Job posting not found.")
        title = job["title"]
        required = (job.get("parsed_jd") or {}).get("skills") or job.get("skills") or []
    if not required:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a job or list the skills you are targeting.")
    overlap = scoring_service.skill_overlap(required, profile.get("skills") or [], text)
    advice = _ai(gemini.skill_gap_advice, text, title, required, overlap["matched_skills"])
    return {
        "target_title": title,
        "match_percentage": round(float(overlap["match_percentage"]), 1),
        "matched_skills": overlap["matched_skills"],
        "missing_skills": overlap["missing_skills"],
        **advice,
    }


@router.post("/chat")
def chat(payload: CareerChatRequest, current_user: CurrentUser = Depends(require_candidate)) -> dict[str, str]:
    text, _ = _resume_text(current_user)
    history = [t.model_dump() for t in payload.history]
    return {"reply": _ai(gemini.career_chat, text, history, payload.message)}
