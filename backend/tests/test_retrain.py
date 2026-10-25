from app.ml.models.retrain import fit_weights


def _row(skills, context, years, edu, target, delta=20):
    return {"delta": delta, "override_score": target,
            "features": {"skills": skills, "experience_context": context, "years": years, "education": edu}}


def test_needs_minimum_samples():
    result = fit_weights([_row(50, 50, 100, 100, 80)] * 3)
    assert result["status"] == "skipped"


def test_small_deltas_are_ignored():
    result = fit_weights([_row(50, 50, 100, 100, 55, delta=5)] * 10)
    assert result["status"] == "skipped" and result["samples"] == 0


def test_learns_skill_heavy_weights():
    # Humans score candidates almost purely on skills
    rows = [_row(s, c, 100, 100, s) for s, c in [(90, 20), (30, 80), (70, 40), (20, 90), (60, 60), (85, 10)]]
    result = fit_weights(rows)
    assert result["status"] == "updated"
    weights = result["weights"]
    assert abs(sum(weights.values()) - 1) < 1e-3
    assert weights["skills"] == max(weights.values())
