import logging
from typing import Dict, Optional

logger = logging.getLogger(__name__)

DEFAULT_WEIGHTS = {
    "skills": 0.30,
    "experience_context": 0.50,
    "years": 0.10,
    "education": 0.10,
}

# Fresh candidates don't have experience, so we judge them on Skills and Education
ENTRY_LEVEL_WEIGHTS = {
    "skills": 0.50,
    "experience_context": 0.30,
    "years": 0.00,
    "education": 0.20,
}

# Set at runtime from the `system_settings` table (see app.services.scoring_service).
_runtime_weights: Optional[Dict[str, float]] = None


def set_runtime_weights(weights: Optional[Dict[str, float]]) -> None:
    """Override the experienced-candidate weights (e.g. from admin settings)."""
    global _runtime_weights
    _runtime_weights = dict(weights) if weights else None


def _normalise(weights: Dict[str, float]) -> Dict[str, float]:
    total = sum(weights.values())
    if total <= 0:
        raise ValueError("All weights cannot be zero.")
    return {k: v / total for k, v in weights.items()}


def get_scoring_weights(is_entry_level: bool = False) -> dict:
    """
    Returns scoring weights.
    If is_entry_level is True (JD requires 0 years of experience), it favors Skills.
    Otherwise the admin-configured weights are used (falling back to defaults).
    """
    try:
        if is_entry_level:
            return _normalise(ENTRY_LEVEL_WEIGHTS)
        return _normalise(_runtime_weights or DEFAULT_WEIGHTS)
    except Exception as e:
        logger.error(f"Error loading weights, using defaults: {e}")
        return dict(DEFAULT_WEIGHTS)
