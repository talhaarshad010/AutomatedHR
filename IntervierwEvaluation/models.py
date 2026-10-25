from pydantic import BaseModel, Field
from typing import List, Optional

class EvaluationRequest(BaseModel):
    job_role: str
    transcript: str

class BehavioralEvaluationRequest(BaseModel):
    transcript: str

# Response Models for Schema Enforcement
class Strength(BaseModel):
    point: Optional[str] = None
    evidence_from_transcript: str
    
class Weakness(BaseModel):
    point: Optional[str] = None
    evidence_from_transcript: str
    actionable_advice: Optional[str] = None

class TechnicalScores(BaseModel):
    technical_depth: float
    system_design: float
    communication: float
    problem_solving: float
    culture_collaboration: float
    overall_score: float

class BehavioralScores(BaseModel):
    cultural_fit: float
    leadership: float
    communication: float
    overall_score: float

class TechnicalFeedback(BaseModel):
    executive_summary: str
    strengths: List[Strength]
    weaknesses: List[Weakness]
    detailed_analysis: str

class BehavioralFeedback(BaseModel):
    executive_summary: str
    star_method_usage: str
    strengths: List[Strength]
    weaknesses: List[Weakness]

class TechnicalEvaluationResponse(BaseModel):
    scores: TechnicalScores
    feedback: TechnicalFeedback
    hire_recommendation: str

class BehavioralEvaluationResponse(BaseModel):
    scores: BehavioralScores
    feedback: BehavioralFeedback
    hire_recommendation: str
