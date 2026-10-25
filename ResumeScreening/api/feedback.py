from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Dict, Any, Optional
from api.db_setup import ActiveLearningDB
import logging

logger = logging.getLogger(__name__)

router = APIRouter()
# We initialize the DB singleton globally for this router
db = ActiveLearningDB()

class FeedbackRequest(BaseModel):
    application_id: str
    original_ai_score: float
    human_override_score: float
    corrected_features: Dict[str, Any]

class FeedbackResponse(BaseModel):
    status: str
    delta: float
    message: str

@router.post("/feedback", response_model=FeedbackResponse)
async def log_feedback(request: FeedbackRequest):
    """
    Receives manual human-in-the-loop overrides and logs them to the Active Learning DB.
    """
    # 1. Calculate Absolute Delta
    delta = abs(request.human_override_score - request.original_ai_score)
    delta = round(delta, 2)
    
    # 2. Insert into Database
    success = db.log_override(
        application_id=request.application_id,
        original_ai_score=request.original_ai_score,
        human_override_score=request.human_override_score,
        corrected_features=request.corrected_features
    )
    
    # 3. Formulate Response
    if success:
        logger.info(f"Feedback logged successfully for {request.application_id} (Delta: {delta}%)")
        return FeedbackResponse(
            status="success",
            delta=delta,
            message="Feedback successfully recorded for ML retrain."
        )
    else:
        logger.error(f"Failed to log feedback for {request.application_id}")
        raise HTTPException(status_code=500, detail="Failed to write to Active Learning DB.")
