"""Active-learning weight retraining.

Learns new scoring weights from HR score overrides with a constrained linear
regression (non-negative coefficients, no intercept). The caller persists the
result (see app.routers.admin) — this module has no database or file I/O.
"""

import logging
from typing import Any, Dict, List

import numpy as np

logger = logging.getLogger(__name__)

FEATURE_KEYS = ["skills", "experience_context", "years", "education"]
MIN_SAMPLES = 5
MIN_DELTA = 15.0
MAX_ACCEPTABLE_MSE = 400.0  # Heuristic: above this, human feedback is contradictory


def extract_features(overrides: List[Dict[str, Any]]):
    """Build (X, y) from override rows.

    Only overrides whose |delta| > MIN_DELTA are used. Each row's ``features``
    holds the raw (unweighted, 0-100) component scores captured at override time.
    """
    X, y = [], []
    for row in overrides:
        if abs(float(row.get("delta") or 0)) <= MIN_DELTA:
            continue
        features = row.get("features") or {}
        if "skills" not in features or "experience_context" not in features:
            continue
        X.append([
            float(features["skills"]),
            float(features["experience_context"]),
            float(features.get("years", 100.0)),
            float(features.get("education", 100.0)),
        ])
        y.append(float(row["override_score"]))
    return np.array(X), np.array(y)


def fit_weights(overrides: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Return {"status", "weights", "mse", "samples", "message"}."""
    from sklearn.linear_model import LinearRegression

    X, y = extract_features(overrides)
    if len(X) < MIN_SAMPLES:
        return {
            "status": "skipped",
            "weights": None,
            "mse": None,
            "samples": int(len(X)),
            "message": f"Need at least {MIN_SAMPLES} significant overrides (>{MIN_DELTA:.0f} pts); have {len(X)}.",
        }

    model = LinearRegression(positive=True, fit_intercept=False)
    model.fit(X, y)
    mse = float(np.mean((model.predict(X) - y) ** 2))
    total = float(np.sum(model.coef_))
    if total <= 0:
        return {"status": "skipped", "weights": None, "mse": mse, "samples": int(len(X)),
                "message": "Model learned zero weights; keeping current weights."}

    weights = {k: round(float(v) / total, 4) for k, v in zip(FEATURE_KEYS, model.coef_)}
    if mse >= MAX_ACCEPTABLE_MSE:
        return {"status": "rejected", "weights": weights, "mse": mse, "samples": int(len(X)),
                "message": f"Training error too high (MSE {mse:.1f}); feedback looks contradictory."}

    logger.info("Retrained weights %s (MSE %.2f, n=%d)", weights, mse, len(X))
    return {"status": "updated", "weights": weights, "mse": mse, "samples": int(len(X)),
            "message": f"Learned new weights from {len(X)} overrides."}
