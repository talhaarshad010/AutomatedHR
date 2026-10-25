import sys
import threading
import types

from app.services import scoring_service


class _FakeCalculator:
    def calculate(self, candidate, jd):
        return {"final_score": 50.0, "knockout": {"failed": False, "reason": None}, "explanation": "", "breakdown": {}}


def test_first_score_loads_calculator_without_deadlock(monkeypatch):
    """Regression: scoring held the load lock while lazily loading the calculator."""
    fake_module = types.ModuleType("app.ml.scoring.aggregator")
    fake_module.ScoreCalculator = _FakeCalculator
    monkeypatch.setitem(sys.modules, "app.ml.scoring.aggregator", fake_module)
    monkeypatch.setattr(scoring_service, "_engine", {
        "bias": types.SimpleNamespace(mitigate_bias=lambda t: t),
        "synthesizer": types.SimpleNamespace(process_resume=lambda t: '{"skills": []}'),
    })

    result = {}
    worker = threading.Thread(target=lambda: result.update(scoring_service.score_resume("python dev", {"skills": ["Python"]})))
    worker.start()
    worker.join(timeout=10)

    assert not worker.is_alive(), "score_resume deadlocked"
    assert result["final_score"] == 50.0
