"""
Bulk screening: HR uploads external CVs and scores them against a JD with
live WebSocket progress (ported from the ResumeScreening module), plus
job-wide re-scoring ("Refresh Engine").
"""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect, status
from fastapi.concurrency import run_in_threadpool

from ..core.auth import decode_supabase_token, require_staff
from ..core.roles import UserRole
from ..schemas.auth import CurrentUser
from ..services import scoring_service
from ..services.ats_common import get_job_or_404, read_resume_upload
from ..services.screening import queue_rescore, rescore_applications
from ..services.system_settings import get_settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/screening", tags=["Screening"])

_STAFF = {UserRole.HR_ADMIN.value, UserRole.HIRING_MANAGER.value, UserRole.IT_ADMIN.value}


@router.post("/extract-text")
async def extract_text(file: UploadFile = File(...), _user: CurrentUser = Depends(require_staff)) -> dict[str, Any]:
    content = await read_resume_upload(file)
    text = await run_in_threadpool(scoring_service.extract_text_from_bytes, content, file.filename or "")
    if not text.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Could not extract text from file.")
    return {"text": text, "filename": file.filename}


@router.post("/rescore", status_code=status.HTTP_202_ACCEPTED)
async def refresh_engine(
    background_tasks: BackgroundTasks,
    job_id: UUID | None = None,
    _user: CurrentUser = Depends(require_staff),
) -> dict[str, Any]:
    """Re-score open applications for one job, or for every job when none is given."""
    if job_id:
        get_job_or_404(str(job_id))
    ids = queue_rescore(str(job_id) if job_id else None)
    if ids:
        background_tasks.add_task(rescore_applications, str(job_id) if job_id else None, ids)
    return {"status": "queued", "count": len(ids)}


@router.websocket("/ws/batch")
async def batch_match(websocket: WebSocket) -> None:
    """Protocol: client sends {token, jd_text, resumes: [{id, filename, text}]}; server streams
    progress / result_update / result_error messages and a final 'complete'."""
    await websocket.accept()
    try:
        data = await websocket.receive_json()
        try:
            claims = decode_supabase_token(data.get("token", ""))
        except Exception:  # noqa: BLE001
            await websocket.send_json({"type": "error", "message": "Not authenticated."})
            await websocket.close(code=4401)
            return
        if (claims.get("app_metadata") or {}).get("role") not in _STAFF:
            await websocket.send_json({"type": "error", "message": "Access denied."})
            await websocket.close(code=4403)
            return

        jd_text = (data.get("jd_text") or "").strip()
        job_id = data.get("job_id")
        resumes = data.get("resumes") or []
        if not (jd_text or job_id) or not resumes:
            await websocket.send_json({"type": "error", "message": "Missing JD or Resumes"})
            await websocket.close()
            return

        await websocket.send_json({"type": "progress", "progress": 5, "message": "Parsing Job Description..."})
        try:
            job_weights = None
            if job_id:
                job = await run_in_threadpool(get_job_or_404, job_id)
                job_weights = job.get("scoring_weights")
                parsed_jd = job.get("parsed_jd") or await run_in_threadpool(scoring_service.parse_job, job)
            else:
                parsed_jd = await run_in_threadpool(
                    scoring_service.parse_job, {"title": "Ad-hoc screening", "description": jd_text})
        except Exception as exc:  # noqa: BLE001
            await websocket.send_json({"type": "error", "message": f"Error parsing Job Description: {exc}"})
            await websocket.close()
            return

        weights = get_settings()["weights"]
        results = []
        total = len(resumes)
        for idx, resume in enumerate(resumes):
            await websocket.send_json({
                "type": "progress", "progress": 5 + int(95 * idx / total),
                "message": f"Scoring Candidate {idx + 1} of {total}: {resume.get('filename', 'Unknown')}",
            })
            try:
                result = await run_in_threadpool(scoring_service.score_resume, resume.get("text", ""), parsed_jd, weights, job_weights)
                result["id"] = resume.get("id")
                result["filename"] = resume.get("filename")
                results.append(result)
                await websocket.send_json({"type": "result_update", "result": result})
            except Exception as exc:  # noqa: BLE001 — one bad CV must not stop the batch
                logger.exception("Batch scoring failed for %s", resume.get("filename"))
                await websocket.send_json({"type": "result_error", "id": resume.get("id"),
                                           "filename": resume.get("filename"), "message": str(exc)})

        await websocket.send_json({
            "type": "complete", "progress": 100, "message": "Batch processing complete!", "results": results,
            "job_description": {"skills": parsed_jd["skills"], "years": parsed_jd["minimum_years_experience"],
                                "education": parsed_jd["mandatory_degree"]},
        })
    except WebSocketDisconnect:
        logger.info("Client disconnected from batch WebSocket")
