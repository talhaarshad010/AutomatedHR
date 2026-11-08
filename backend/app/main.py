"""
FastAPI application entry point for Recruito Post-Hiring.

Run locally with:
    uvicorn app.main:app --reload --port 8000
"""

import re

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core.config import settings
from .routers.post_hiring import router as post_hiring_router
from .routers.dashboard import router as dashboard_router
from .routers.offers import router as offers_router
from .routers.documents import router as documents_router
from .routers.pre_boarding import router as pre_boarding_router
from .routers.onboarding import router as onboarding_router
from .routers.directory import router as directory_router
from .routers.profile import router as profile_router
from .routers.probation import router as probation_router
from .routers.attendance import router as attendance_router
from .routers.leaves import router as leaves_router
from .routers.analytics import router as analytics_router
from .routers.webhooks import router as webhooks_router
from .routers.performance import router as performance_router
from .routers.candidates import router as candidates_router
from .routers.auth import router as auth_router
from .routers.jobs import router as jobs_router
from .routers.applications import router as applications_router
from .routers.interviews import router as interviews_router
from .routers.screening import router as screening_router
from .routers.career import router as career_router
from .routers.admin import router as admin_router
from .routers.ats_dashboard import router as ats_dashboard_router
from .routers.notifications import router as notifications_router
from .routers.changes import router as changes_router
from .routers.employees import router as employees_router
from .routers.emails import router as emails_router
from .routers.payroll import router as payroll_router

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Unified API for Recruito: AI resume screening, interview evaluation and post-hiring HR.",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ── CORS ───────────────────────────────────────────────────────────
# Allow the Next.js frontend (typically localhost:3000 in dev) to
# call the API.  In production, restrict `allow_origins` to your
# actual domain(s).
_ALLOWED_ORIGINS = [settings.frontend_url, "http://localhost:3000", "http://127.0.0.1:3000"] + [
    o.strip() for o in settings.cors_origins.split(",") if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Undo-Id", "X-Undo-Label"],
)

# ── Routers ────────────────────────────────────────────────────────
_prefix = "/api/v1"

app.include_router(post_hiring_router, prefix=_prefix)
app.include_router(dashboard_router, prefix=_prefix)
app.include_router(offers_router, prefix=_prefix)
app.include_router(documents_router, prefix=_prefix)
app.include_router(pre_boarding_router, prefix=_prefix)
app.include_router(onboarding_router, prefix=_prefix)
app.include_router(directory_router, prefix=_prefix)
app.include_router(profile_router, prefix=_prefix)
app.include_router(probation_router, prefix=_prefix)
app.include_router(attendance_router, prefix=_prefix)
app.include_router(leaves_router, prefix=_prefix)
app.include_router(analytics_router, prefix=_prefix)
app.include_router(webhooks_router, prefix=_prefix)
app.include_router(performance_router, prefix=_prefix)
app.include_router(candidates_router, prefix=_prefix)

# ATS (pre-hire) routers
app.include_router(auth_router, prefix=_prefix)
app.include_router(jobs_router, prefix=_prefix)
app.include_router(applications_router, prefix=_prefix)
app.include_router(interviews_router, prefix=_prefix)
app.include_router(screening_router, prefix=_prefix)
app.include_router(career_router, prefix=_prefix)
app.include_router(admin_router, prefix=_prefix)
app.include_router(ats_dashboard_router, prefix=_prefix)
app.include_router(notifications_router, prefix=_prefix)
app.include_router(changes_router, prefix=_prefix)
app.include_router(employees_router, prefix=_prefix)
app.include_router(emails_router, prefix=_prefix)
app.include_router(payroll_router, prefix=_prefix)


# ── Global exception handler ──────────────────────────────────────
# Catches any unhandled exception and returns a generic 500 instead
# of leaking a Python traceback to the client.

@app.exception_handler(Exception)
async def _global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    # In debug mode, include the error message for local development.
    detail = str(exc) if settings.debug else "An internal error occurred."
    # Unhandled errors bypass CORSMiddleware; without these headers the
    # browser hides the response and reports a generic network error.
    headers = {}
    origin = request.headers.get("origin")
    if origin and (origin in _ALLOWED_ORIGINS or (settings.cors_origin_regex and re.fullmatch(settings.cors_origin_regex, origin))):
        headers = {"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Vary": "Origin"}
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": detail},
        headers=headers,
    )


# ── Root ───────────────────────────────────────────────────────────

@app.get("/")
async def root() -> dict[str, str]:
    return {"service": settings.app_name, "status": "running"}


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "healthy"}
