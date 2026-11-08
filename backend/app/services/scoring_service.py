"""
Resume-screening engine (ported from the ResumeScreening module).

Wraps text extraction, bias masking, resume/JD parsing and weighted scoring
behind lazily loaded singletons so the API starts quickly and the heavy
models load on first use. All functions are CPU-bound and synchronous —
call them from BackgroundTasks or a threadpool.
"""

from __future__ import annotations

import json
import logging
import os
import tempfile
import threading
import time
from typing import Any

logger = logging.getLogger(__name__)

_load_lock = threading.Lock()   # guards lazy model loading
_score_lock = threading.Lock()  # serialises weight changes + scoring (ScoreCalculator keeps per-call state)
_engine: dict[str, Any] = {}
_stats = {"scored": 0, "total_seconds": 0.0, "last_scored_at": None}


def _get(name: str):
    """Instantiate engine components on first use."""
    if name not in _engine:
        with _load_lock:
            if name not in _engine:
                if name == "synthesizer":
                    from ..ml.extractors.synthesizer import ResumeSynthesizer
                    _engine[name] = ResumeSynthesizer()
                elif name == "jd_parser":
                    from ..ml.extractors.jd_parser import JobDescriptionParser
                    _engine[name] = JobDescriptionParser()
                elif name == "calculator":
                    from ..ml.scoring.aggregator import ScoreCalculator
                    _engine[name] = ScoreCalculator()
                elif name == "bias":
                    from ..ml.extractors.bias_mitigation import BiasMitigator
                    _engine[name] = BiasMitigator()
                elif name == "skill_matcher":
                    from ..ml.scoring.overlap import SkillMatcher
                    _engine[name] = SkillMatcher()
    return _engine[name]


def engine_status() -> dict[str, Any]:
    scored = _stats["scored"]
    return {
        "models_loaded": sorted(_engine.keys()),
        "candidates_scored": scored,
        "avg_ms_per_candidate": round(_stats["total_seconds"] * 1000 / scored) if scored else None,
        "last_scored_at": _stats["last_scored_at"],
    }


# ── Text extraction ──────────────────────────────────────────────

ALLOWED_RESUME_EXTENSIONS = {".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg"}


def extract_text_from_bytes(content: bytes, filename: str) -> str:
    from ..ml.utils.document_reader import extract_text

    suffix = os.path.splitext(filename or "")[1].lower() or ".pdf"
    fd, path = tempfile.mkstemp(suffix=suffix)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(content)
        return extract_text(path)
    finally:
        try:
            os.remove(path)
        except OSError:
            logger.warning("Could not remove temp file %s", path)


# ── Parsing ──────────────────────────────────────────────────────

def parse_resume(text: str) -> dict[str, Any]:
    """Structured profile (name, contact, skills, experience, education ...)."""
    return json.loads(_get("synthesizer").process_resume(text))


def job_to_text(job: dict[str, Any]) -> str:
    """Render a job posting as a JD document the parser understands."""
    parts = [job.get("title") or ""]
    if job.get("description"):
        parts += ["Responsibilities:", job["description"]]
    reqs = list(job.get("requirements") or [])
    if job.get("min_years"):
        reqs.append(f"{job['min_years']}+ years of experience")
    if job.get("degree"):
        reqs.append(f"{job['degree']} degree required")
    if job.get("skills"):
        reqs.append("Skills: " + ", ".join(job["skills"]))
    if reqs:
        parts += ["Requirements:", *reqs]
    return "\n".join(parts)


def parse_job(job: dict[str, Any]) -> dict[str, Any]:
    """Parse a job posting; explicit HR-entered fields override heuristics."""
    from ..ml.schemas.job_description import ParsedJDSchema

    parsed = ParsedJDSchema.model_validate_json(_get("jd_parser").parse(job_to_text(job)))
    skills = {s.lower(): s for s in parsed.skills}
    for skill in job.get("skills") or []:
        skills.setdefault(skill.lower(), skill)
    parsed.skills = list(skills.values())
    parsed.name = job.get("title")
    if job.get("min_years") is not None:
        parsed.minimum_years_experience = int(job["min_years"])
    if job.get("degree"):
        parsed.mandatory_degree = job["degree"]
    return parsed.model_dump()


def analyze_draft(job: dict[str, Any]) -> dict[str, Any]:
    """Live feedback for the job-posting editor."""
    parsed = parse_job(job)
    explicit = {s.lower() for s in job.get("skills") or []}
    detected = [s for s in parsed["skills"] if s.lower() not in explicit]
    description = job.get("description") or ""
    checks = {
        "has_title": bool(job.get("title")),
        "has_description": len(description.split()) >= 60,
        "has_responsibilities": bool(parsed["experience"] and parsed["experience"][0].get("description")),
        "has_skills": len(parsed["skills"]) >= 3,
        "has_experience": bool(parsed["minimum_years_experience"]),
        "has_degree": bool(parsed["mandatory_degree"]),
    }
    suggestions = []
    if not checks["has_description"]:
        suggestions.append("Expand the description to at least 60 words so semantic matching has context.")
    if not checks["has_skills"]:
        suggestions.append("List at least 3 mandatory competencies.")
    if not checks["has_experience"]:
        suggestions.append("State the minimum years of experience to enable the experience filter.")
    if not checks["has_degree"]:
        suggestions.append("Specify a degree requirement if one is mandatory.")
    if detected:
        suggestions.append(f"Detected skills not in your list: {', '.join(detected[:6])}.")
    quality = round(100 * sum(checks.values()) / len(checks))
    return {
        "quality_score": quality,
        "skills": parsed["skills"],
        "detected_skills": detected,
        "minimum_years_experience": parsed["minimum_years_experience"],
        "mandatory_degree": parsed["mandatory_degree"],
        "checks": checks,
        "suggestions": suggestions,
    }


# ── Scoring ──────────────────────────────────────────────────────

def score_resume(
    resume_text: str,
    parsed_jd: dict[str, Any],
    weights: dict[str, float] | None = None,
    job_weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Bias-mask, parse and score a resume against a parsed JD.

    ``job_weights`` (set by HR on the posting) take priority over the global
    ``weights`` and over the automatic entry-level profile.
    """
    from ..ml.schemas.job_description import ParsedJDSchema
    from ..ml.scoring.config import set_runtime_weights

    started = time.time()
    clean_text = _get("bias").mitigate_bias(resume_text)
    candidate = parse_resume(clean_text)
    candidate["raw_text"] = clean_text
    jd = ParsedJDSchema.model_validate(parsed_jd)
    calculator = _get("calculator")  # load outside the scoring lock
    with _score_lock:
        set_runtime_weights(weights)
        calculator.custom_weights = job_weights or None
        try:
            result = calculator.calculate(candidate, jd)
        finally:
            calculator.custom_weights = None

    elapsed = time.time() - started
    _stats["scored"] += 1
    _stats["total_seconds"] += elapsed
    _stats["last_scored_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    candidate.pop("raw_text", None)
    candidate.pop("raw_entities", None)
    result["candidate_profile"] = candidate
    result["elapsed_ms"] = round(elapsed * 1000)
    return result


def skill_overlap(required: list[str], candidate_skills: list[str], raw_text: str = "") -> dict[str, Any]:
    """Fast taxonomy-based skill match (no full scoring)."""
    if not required:
        return {"match_percentage": 0.0, "matched_skills": [], "missing_skills": []}
    return _get("skill_matcher").calculate_overlap(required, candidate_skills, raw_text)


def raw_features(breakdown: dict[str, Any]) -> dict[str, float]:
    """Unweighted component scores, as used by active-learning retraining."""
    return {
        "skills": float(breakdown.get("skills", {}).get("score", 0)),
        "experience_context": float(breakdown.get("experience_context", {}).get("score", 0)),
        "years": float(breakdown.get("years_experience", {}).get("score", 100)),
        "education": float(breakdown.get("education", {}).get("score", 100)),
    }
