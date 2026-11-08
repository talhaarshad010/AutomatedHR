"""Gemini response schemas (used for structured-output enforcement)."""

from typing import List, Optional

from pydantic import BaseModel


class Strength(BaseModel):
    point: Optional[str] = None
    evidence_from_transcript: str


class Weakness(BaseModel):
    point: Optional[str] = None
    evidence_from_transcript: str
    actionable_advice: Optional[str] = None


class Sentiment(BaseModel):
    label: str
    confidence: float
    summary: str


class Correctness(BaseModel):
    percentage: float
    summary: str


class Insight(BaseModel):
    title: str
    description: str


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
    sentiment: Sentiment
    correctness: Correctness
    insights: List[Insight]
    hire_recommendation: str


class BehavioralEvaluationResponse(BaseModel):
    scores: BehavioralScores
    feedback: BehavioralFeedback
    sentiment: Sentiment
    correctness: Correctness
    insights: List[Insight]
    hire_recommendation: str


# ── Career coach ─────────────────────────────────────────────────

class RewrittenBullet(BaseModel):
    original: str
    improved: str
    rationale: str


class RewriteResponse(BaseModel):
    bullets: List[RewrittenBullet]
    summary_tip: str


class SkillGap(BaseModel):
    skill: str
    importance: str
    why_it_matters: str
    how_to_learn: str
    estimated_weeks: int


class SkillGapAdvice(BaseModel):
    overview: str
    gaps: List[SkillGap]
    strengths_to_highlight: List[str]


# ── Email drafting / document extraction ─────────────────────────

class DraftedEmail(BaseModel):
    subject: str
    body: str


class ExtractedProfile(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    cnic: Optional[str] = None
    date_of_birth: Optional[str] = None
    gender: Optional[str] = None
    marital_status: Optional[str] = None
    nationality: Optional[str] = None
    blood_group: Optional[str] = None
    phone: Optional[str] = None
    personal_email: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    highest_qualification: Optional[str] = None
    bank_name: Optional[str] = None
    bank_account_title: Optional[str] = None
    bank_account_number: Optional[str] = None
    tax_number: Optional[str] = None
