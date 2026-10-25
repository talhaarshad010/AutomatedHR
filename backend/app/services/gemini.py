"""
Google Gemini client for interview evaluation and the career coach.

Ported from the standalone IntervierwEvaluation service. All calls are
synchronous (the SDK is blocking) — run them from a threadpool, e.g. by
declaring the endpoint with plain ``def``.
"""

from __future__ import annotations

import json
import logging
import time
from functools import lru_cache
from typing import Any

from ..core.config import settings
from ..schemas.evaluation import (
    BehavioralEvaluationResponse,
    RewriteResponse,
    SkillGapAdvice,
    TechnicalEvaluationResponse,
)
from .prompts import (
    SYSTEM_PROMPT_BEHAVIORAL,
    SYSTEM_PROMPT_CAREER_CHAT,
    SYSTEM_PROMPT_CAREER_REWRITE,
    SYSTEM_PROMPT_SKILL_GAPS,
    SYSTEM_PROMPT_TECHNICAL,
)

logger = logging.getLogger(__name__)


class GeminiUnavailable(RuntimeError):
    """Raised when the API key is missing or the model call fails."""


@lru_cache(maxsize=1)
def _client():
    if not settings.gemini_api_key or settings.gemini_api_key == "your_api_key_here":
        return None
    from google import genai

    return genai.Client(api_key=settings.gemini_api_key)


def is_configured() -> bool:
    return _client() is not None


_RETRYABLE = ("503", "429", "UNAVAILABLE", "RESOURCE_EXHAUSTED", "overloaded", "high demand")


def _with_retries(call, attempts: int = 3):
    """Retry transient Gemini errors (overload / rate limit), then try the fallback model once."""
    models = [settings.gemini_model]
    if settings.gemini_fallback_model and settings.gemini_fallback_model not in models:
        models.append(settings.gemini_fallback_model)
    last: Exception | None = None
    for model in models:
        for attempt in range(attempts):
            try:
                return call(model)
            except Exception as exc:  # noqa: BLE001
                last = exc
                if not any(marker in str(exc) for marker in _RETRYABLE):
                    raise
                logger.warning("Gemini %s busy (attempt %d/%d): %s", model, attempt + 1, attempts, exc)
                time.sleep(1.5 * 2 ** attempt)
    raise last  # type: ignore[misc]


def _generate_json(system_prompt: str, user_prompt: str, schema: type, temperature: float = 0.0) -> dict[str, Any]:
    client = _client()
    if client is None:
        raise GeminiUnavailable("GEMINI_API_KEY is not configured.")
    from google.genai import types

    config = types.GenerateContentConfig(
        system_instruction=system_prompt,
        response_mime_type="application/json",
        response_schema=schema,
        temperature=temperature,
        top_k=1,
        top_p=0.1,
    )
    try:
        response = _with_retries(lambda model: client.models.generate_content(model=model, contents=user_prompt, config=config))
        return json.loads(response.text)
    except Exception as exc:  # noqa: BLE001 — surface a clean error to the API layer
        logger.exception("Gemini call failed")
        raise GeminiUnavailable(f"AI evaluation failed: {exc}") from exc


# ── Interview evaluation ─────────────────────────────────────────

def evaluate_technical(job_role: str, transcript: str) -> dict[str, Any]:
    user_prompt = f"""
    Please evaluate the following interview transcript based on your system instructions.

    Job Role / Context: {job_role}

    Here is the transcript:
    \"\"\"
    {transcript}
    \"\"\"
    """
    return _generate_json(SYSTEM_PROMPT_TECHNICAL, user_prompt, TechnicalEvaluationResponse)


def evaluate_behavioral(transcript: str) -> dict[str, Any]:
    user_prompt = f"""
    Transcript:
    \"\"\"
    {transcript}
    \"\"\"
    """
    return _generate_json(SYSTEM_PROMPT_BEHAVIORAL, user_prompt, BehavioralEvaluationResponse)


# ── Career coach ─────────────────────────────────────────────────

def rewrite_bullets(resume_text: str, target_title: str) -> dict[str, Any]:
    user_prompt = f"Target role: {target_title}\n\nResume:\n\"\"\"\n{resume_text[:12000]}\n\"\"\""
    return _generate_json(SYSTEM_PROMPT_CAREER_REWRITE, user_prompt, RewriteResponse, temperature=0.4)


def skill_gap_advice(resume_text: str, target_title: str, required: list[str], matched: list[str]) -> dict[str, Any]:
    user_prompt = (
        f"Target role: {target_title}\n"
        f"Required skills: {', '.join(required) or 'not specified'}\n"
        f"Already matched: {', '.join(matched) or 'none'}\n\n"
        f"Resume:\n\"\"\"\n{resume_text[:12000]}\n\"\"\""
    )
    return _generate_json(SYSTEM_PROMPT_SKILL_GAPS, user_prompt, SkillGapAdvice, temperature=0.3)


def career_chat(resume_text: str, history: list[dict[str, str]], message: str) -> str:
    client = _client()
    if client is None:
        raise GeminiUnavailable("GEMINI_API_KEY is not configured.")
    from google.genai import types

    contents = [
        types.Content(role="user", parts=[types.Part(text=f"My resume for context:\n{resume_text[:12000]}")]),
        types.Content(role="model", parts=[types.Part(text="Thanks — I've read your resume. How can I help?")]),
    ]
    for turn in history[-12:]:
        role = "model" if turn.get("role") == "assistant" else "user"
        contents.append(types.Content(role=role, parts=[types.Part(text=turn.get("content", ""))]))
    contents.append(types.Content(role="user", parts=[types.Part(text=message)]))

    config = types.GenerateContentConfig(system_instruction=SYSTEM_PROMPT_CAREER_CHAT, temperature=0.6)
    try:
        response = _with_retries(lambda model: client.models.generate_content(model=model, contents=contents, config=config))
        return response.text or ""
    except Exception as exc:  # noqa: BLE001
        logger.exception("Gemini chat failed")
        raise GeminiUnavailable(f"Career coach is unavailable: {exc}") from exc
