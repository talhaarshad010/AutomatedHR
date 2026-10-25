"""Recruiting dashboard: pipeline KPIs, funnel, score distribution, activity."""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends

from ..core.auth import require_staff
from ..core.supabase_client import get_supabase_admin
from ..schemas.auth import CurrentUser

router = APIRouter(prefix="/ats", tags=["Recruiting Dashboard"])

_FUNNEL = [
    ("Applied", {"Applied", "Screening", "HR_Round", "Technical_Round", "CEO_Round", "Finalist", "Offered", "Hired"}),
    ("Screened", {"Screening", "HR_Round", "Technical_Round", "CEO_Round", "Finalist", "Offered", "Hired"}),
    ("Interviewing", {"HR_Round", "Technical_Round", "CEO_Round", "Finalist", "Offered", "Hired"}),
    ("Final Rounds", {"CEO_Round", "Finalist", "Offered", "Hired"}),
    ("Offered", {"Offered", "Hired"}),
    ("Hired", {"Hired"}),
]


@router.get("/dashboard")
async def dashboard(_user: CurrentUser = Depends(require_staff)) -> dict[str, Any]:
    sb = get_supabase_admin()
    apps = sb.table("application").select("status, match_score, applied_at, screening_status").execute().data
    jobs = sb.table("job_posting").select("status").execute().data
    now = datetime.now(timezone.utc)
    week_ago = now - timedelta(days=7)
    two_weeks_ago = now - timedelta(days=14)

    def applied_between(start: datetime, end: datetime) -> int:
        return sum(1 for a in apps if start <= datetime.fromisoformat(a["applied_at"]) < end)

    this_week, last_week = applied_between(week_ago, now), applied_between(two_weeks_ago, week_ago)
    statuses = Counter(a["status"] for a in apps)
    scores = [float(a["match_score"]) for a in apps if a["match_score"] is not None]
    buckets = Counter(min(int(s // 20), 4) for s in scores)
    upcoming = sb.table("interview_round").select("id", count="exact").eq("status", "Scheduled").gte(
        "scheduled_at", now.isoformat()).execute().count or 0

    return {
        "kpis": {
            "total_candidates": len(apps),
            "new_this_week": this_week,
            "weekly_change_pct": round(100 * (this_week - last_week) / last_week, 1) if last_week else None,
            "in_screening": statuses["Applied"] + statuses["Screening"],
            "in_final_rounds": statuses["CEO_Round"] + statuses["Finalist"],
            "interviewing": statuses["HR_Round"] + statuses["Technical_Round"] + statuses["CEO_Round"],
            "open_jobs": sum(1 for j in jobs if j["status"] == "Published"),
            "draft_jobs": sum(1 for j in jobs if j["status"] == "Draft"),
            "offers_out": statuses["Offered"],
            "hired": statuses["Hired"],
            "avg_match_score": round(sum(scores) / len(scores), 1) if scores else None,
            "upcoming_interviews": upcoming,
        },
        "by_status": dict(statuses),
        "funnel": [{"stage": name, "count": sum(1 for a in apps if a["status"] in members)} for name, members in _FUNNEL],
        "score_distribution": [
            {"range": f"{i * 20}-{i * 20 + 20}", "count": buckets.get(i, 0)} for i in range(5)
        ],
        "recent_activity": sb.table("activity_log").select("*").order("created_at", desc=True).limit(8).execute().data,
    }
