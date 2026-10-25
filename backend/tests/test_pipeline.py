from app.services import pipeline


def test_combined_score_uses_resume_weight():
    interview, combined = pipeline.compute_scores(80.0, [7.0, 9.0], resume_weight=0.4)
    assert interview == 8.0
    assert combined == 0.4 * 80 + 0.6 * 80  # 80.0


def test_combined_score_without_interviews_is_match_score():
    assert pipeline.compute_scores(65.5, [], 0.4) == (None, 65.5)


def test_combined_score_without_match_uses_interviews():
    assert pipeline.compute_scores(None, [6.0], 0.4) == (6.0, 60.0)


def test_combined_score_nothing_scored():
    assert pipeline.compute_scores(None, [], 0.4) == (None, None)


def test_passes_threshold_boundary():
    assert pipeline.passes(7.0, threshold=70) is True
    assert pipeline.passes(6.9, threshold=70) is False


def _round(t, passed=None, status="Completed"):
    return {"round_type": t, "passed": passed, "status": status}


def test_next_round_progression():
    assert pipeline.next_schedulable_round([]) == "HR"
    assert pipeline.next_schedulable_round([_round("HR", None, "Scheduled")]) is None
    assert pipeline.next_schedulable_round([_round("HR", False)]) is None
    assert pipeline.next_schedulable_round([_round("HR", True)]) == "Technical"
    assert pipeline.next_schedulable_round([_round("HR", True), _round("Technical", True)]) == "CEO"
    assert pipeline.next_schedulable_round([_round("HR", True), _round("Technical", True), _round("CEO", True)]) is None


def test_cancelled_round_can_be_rescheduled():
    assert pipeline.next_schedulable_round([_round("HR", True), _round("Technical", None, "Cancelled")]) == "Technical"
