"""
Seed a fresh Recruito database with test accounts, jobs and applications.

    cd backend
    .venv/bin/python -m scripts.seed --cvs ../ResumeScreening/TestCvs/new

* One account per role (hr_admin, hiring_manager, it_admin, candidate).
* Every CV in --cvs becomes a candidate account with an application that is
  scored by the real screening engine.
* All accounts share one password: SEED_PASSWORD from .env, or a generated
  one. Credentials are written to backend/seed_accounts.local.md (gitignored).

Re-running is safe: existing users, jobs and applications are reused.
"""

from __future__ import annotations

import argparse
import os
import re
import secrets
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings  # noqa: E402
from app.core.supabase_client import get_supabase_admin  # noqa: E402
from app.services import scoring_service  # noqa: E402
from app.services.ats_common import split_name, store_resume  # noqa: E402
from app.services.screening import screen_application  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[1]
CREDENTIALS_FILE = BACKEND_DIR / "seed_accounts.local.md"
DOMAIN = "recruito.test"

STAFF = [
    ("hr@" + DOMAIN, "Ayesha Khan", "hr_admin"),
    ("manager@" + DOMAIN, "Bilal Ahmed", "hiring_manager"),
    ("it@" + DOMAIN, "Usman Tariq", "it_admin"),
]

JOBS = [
    {
        "title": "Software Developer", "department": "Engineering", "location": "Lahore, PK", "work_mode": "Hybrid",
        "description": "Build and maintain REST APIs and web applications. Collaborate with product and design to ship "
                       "features end to end, write automated tests, review code, and improve performance and reliability "
                       "of services running in production. Participate in sprint planning and mentor junior developers.",
        "requirements": ["Experience shipping production web applications", "Strong grasp of SQL databases"],
        "skills": ["Python", "Django", "JavaScript", "React", "SQL", "Git", "Docker"],
        "min_years": 2, "degree": "Bachelor", "salary_min": 150000, "salary_max": 250000,
        "custom_questions": [{"id": "notice", "question": "What is your notice period?", "required": True}],
    },
    {
        "title": "Data Engineer", "department": "Data", "location": "Karachi, PK", "work_mode": "Remote",
        "description": "Design, build and operate batch and streaming data pipelines. Model data in the warehouse, "
                       "automate ETL/ELT jobs, ensure data quality and lineage, and partner with analysts and ML engineers "
                       "to deliver trusted datasets. Optimise cost and performance of cloud data infrastructure.",
        "requirements": ["Hands-on ETL pipeline development", "Cloud data platform experience"],
        "skills": ["Python", "SQL", "Apache Spark", "Airflow", "AWS", "Data Warehousing", "ETL"],
        "min_years": 3, "degree": "Bachelor", "salary_min": 200000, "salary_max": 350000,
    },
    {
        "title": "Assistant Manager HR", "department": "Human Resources", "location": "Islamabad, PK", "work_mode": "Onsite",
        "description": "Manage end-to-end recruitment, onboarding and employee relations. Maintain HR policies, payroll "
                       "inputs and attendance records, coordinate performance reviews, and support managers with "
                       "people decisions. Drive engagement initiatives and ensure compliance with labour law.",
        "requirements": ["Recruitment and onboarding experience", "Knowledge of labour law"],
        "skills": ["Recruitment", "Onboarding", "Payroll", "Employee Relations", "HRIS", "Communication"],
        "min_years": 3, "degree": "Master", "salary_min": 120000, "salary_max": 200000,
    },
]

# Which job each sample CV applies to (by keyword in the filename)
CV_JOB_HINTS = [("data", "Data Engineer"), ("hr", "Assistant Manager HR"), ("bi_analyst", "Data Engineer")]


def find_user(sb, email: str):
    page = 1
    while True:
        users = sb.auth.admin.list_users(page=page, per_page=200)
        for u in users:
            if (u.email or "").lower() == email.lower():
                return u
        if len(users) < 200:
            return None
        page += 1


def ensure_user(sb, email: str, full_name: str, role: str, password: str) -> str:
    existing = find_user(sb, email)
    if existing:
        sb.auth.admin.update_user_by_id(existing.id, {"password": password, "app_metadata": {"role": role}})
        return existing.id
    created = sb.auth.admin.create_user({
        "email": email, "password": password, "email_confirm": True,
        "user_metadata": {"full_name": full_name}, "app_metadata": {"role": role},
    })
    return created.user.id


def ensure_profile_and_candidate(sb, user_id: str, email: str, full_name: str, **profile) -> str:
    sb.table("profile").upsert({"user_id": user_id, "full_name": full_name, **profile}).execute()
    first, last = split_name(full_name)
    rows = sb.table("candidate").select("id").eq("email", email).limit(1).execute().data
    data = {"first_name": first, "last_name": last, "email": email, "user_id": user_id, "status": "Applicant"}
    if rows:
        sb.table("candidate").update(data).eq("id", rows[0]["id"]).execute()
        return rows[0]["id"]
    return sb.table("candidate").insert(data).execute().data[0]["id"]


def ensure_job(sb, job: dict, created_by: str) -> dict:
    rows = sb.table("job_posting").select("*").eq("title", job["title"]).limit(1).execute().data
    if rows:
        return rows[0]
    row = sb.table("job_posting").insert({**job, "created_by": created_by}).execute().data[0]
    parsed = scoring_service.parse_job(row)
    return sb.table("job_posting").update({"status": "Published", "parsed_jd": parsed, "published_at": datetime.now(timezone.utc).isoformat()}).eq(
        "id", row["id"]).execute().data[0]


def name_from_filename(path: Path) -> str:
    stem = re.sub(r"^Resume_\d+_", "", path.stem)
    words = [w for w in stem.split("_") if w]
    return " ".join(words[:2]) if len(words) >= 2 else stem.replace("_", " ")


def job_for_cv(path: Path, jobs: dict[str, dict]) -> dict:
    lowered = path.stem.lower()
    for hint, title in CV_JOB_HINTS:
        if hint in lowered:
            return jobs[title]
    return jobs["Software Developer"]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cvs", type=Path, help="Folder of sample CVs (PDF/DOCX) to turn into applications")
    parser.add_argument("--limit", type=int, default=10)
    args = parser.parse_args()

    if not settings.supabase_service_role_key:
        sys.exit("SUPABASE_SERVICE_ROLE_KEY is empty in backend/.env — add it, then re-run.")

    password = os.getenv("SEED_PASSWORD") or "Rc-" + secrets.token_urlsafe(9)
    sb = get_supabase_admin()
    accounts: list[tuple[str, str, str]] = []

    staff_ids = {}
    for email, name, role in STAFF:
        staff_ids[role] = ensure_user(sb, email, name, role, password)
        sb.table("profile").upsert({"user_id": staff_ids[role], "full_name": name}).execute()
        accounts.append((role, email, name))
        print(f"✓ {role:15} {email}")

    jobs = {j["title"]: ensure_job(sb, j, staff_ids["hr_admin"]) for j in JOBS}
    print(f"✓ {len(jobs)} published jobs")

    demo_email = "candidate@" + DOMAIN
    demo_id = ensure_user(sb, demo_email, "Sara Malik", "candidate", password)
    ensure_profile_and_candidate(sb, demo_id, demo_email, "Sara Malik")
    accounts.append(("candidate", demo_email, "Sara Malik (no applications yet)"))

    cvs = sorted(p for p in (args.cvs.glob("*") if args.cvs else []) if p.suffix.lower() in {".pdf", ".docx"})[: args.limit]
    for i, cv in enumerate(cvs, start=1):
        full_name = name_from_filename(cv)
        email = f"applicant{i:02d}@{DOMAIN}"
        user_id = ensure_user(sb, email, full_name, "candidate", password)
        content = cv.read_bytes()
        text = scoring_service.extract_text_from_bytes(content, cv.name)
        if not text.strip():
            print(f"✗ {cv.name}: no text extracted, skipped")
            continue
        path = store_resume(content, cv.name, user_id, "application/pdf" if cv.suffix.lower() == ".pdf" else None)
        parsed = scoring_service.parse_resume(text)
        candidate_id = ensure_profile_and_candidate(
            sb, user_id, email, full_name, resume_path=path, resume_filename=cv.name, resume_text=text,
            parsed_profile=parsed, skills=parsed.get("skills", [])[:60],
        )
        job = job_for_cv(cv, jobs)
        existing = sb.table("application").select("id").eq("candidate_id", candidate_id).eq("job_id", job["id"]).limit(1).execute().data
        if existing:
            app_id = existing[0]["id"]
        else:
            app_id = sb.table("application").insert({
                "candidate_id": candidate_id, "job_id": job["id"], "resume_path": path,
                "resume_filename": cv.name, "resume_text": text, "answers": {"notice": "1 month"},
            }).execute().data[0]["id"]
        screen_application(app_id)
        score = sb.table("application").select("match_score").eq("id", app_id).single().execute().data["match_score"]
        accounts.append(("candidate", email, f"{full_name} → {job['title']} ({score}%)"))
        print(f"✓ {full_name:28} → {job['title']:22} score {score}")

    lines = [
        "# Recruito seed accounts (local only — do not commit)",
        "",
        f"Supabase project: {settings.supabase_url}",
        f"Password for every account: `{password}`",
        "",
        "| Role | Email | Notes |",
        "|---|---|---|",
        *[f"| {role} | {email} | {note} |" for role, email, note in accounts],
    ]
    CREDENTIALS_FILE.write_text("\n".join(lines) + "\n")
    print(f"\nCredentials written to {CREDENTIALS_FILE}")


if __name__ == "__main__":
    main()
