from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from models import EvaluationRequest, BehavioralEvaluationRequest
import services

app = FastAPI(
    title="Interview Evaluation API",
    description="API for evaluating interview transcripts using Google Gemini",
    version="1.0.0"
)

# Enable CORS for Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.post("/api/v1/evaluate/technical")
def evaluate_technical(request: EvaluationRequest):
    """
    Evaluates a candidate's technical skills based on the interview transcript.
    """
    if not request.transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript cannot be empty.")
    
    result = services.get_technical_evaluation(request.job_role, request.transcript)
    
    if "error" in result:
        raise HTTPException(status_code=500, detail=f"Failed to generate evaluation: {result['error']}")
        
    return result

@app.post("/api/v1/evaluate/behavioral")
def evaluate_behavioral(request: BehavioralEvaluationRequest):
    """
    Evaluates a candidate's behavioral skills and cultural fit.
    """
    if not request.transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript cannot be empty.")
    
    result = services.get_behavioral_evaluation(request.transcript)
    
    if "error" in result:
        raise HTTPException(status_code=500, detail=f"Failed to generate evaluation: {result['error']}")
        
    return result
