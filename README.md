# Recruito — AI Talent Acquisition & HR Platform

Recruito is one app for the whole hiring lifecycle:

**register → apply → AI resume ranking → HR / Technical / CEO interviews → transcript analysis → offer → pre-boarding → onboarding → employee (attendance, leave, probation, performance)**

| Layer | Stack |
|---|---|
| Frontend | Next.js 14 (App Router, TypeScript), Tailwind, shadcn/ui, Recharts — "Cognitive Architect" design from `UI/` |
| Backend | FastAPI (Python 3.12+), one service at `/api/v1` |
| Database, auth & files | Supabase (Postgres + RLS, Auth with role claims, private storage buckets) |
| Resume AI | spaCy, ESCO skill taxonomy, Microsoft Presidio (bias masking), Sentence-BERT ONNX, extractive QA model |
| Interview & career AI | Google Gemini (structured JSON output) |

```
Recruito/
  backend/     FastAPI app (app/), ML engine (app/ml/), SQL migrations, seed script, tests
  frontend/    Next.js app — candidate, HR, employee and admin portals
  UI/          Original HTML mockups + design system docs
  ResumeScreening/ IntervierwEvaluation/ post-hiring-management/   ← original modules (reference only)
```

## Portals and roles

| Role (`app_metadata.role`) | Portal | Main screens |
|---|---|---|
| `candidate` | `/candidate` | Dashboard (application timeline, Jobs for You), Jobs, Apply, My Applications, Career Coach, Onboarding (offer & documents), Profile |
| `hr_admin`, `hiring_manager`, `it_admin` | `/hr`, `/post-hiring`, `/admin` | Ranked candidates, Talent pool, Candidate profile workflow, Jobs & job editor, Interviews & Transcript Analyzer, Bulk screening, Analytics, Offers, Documents, Onboarding, Employees, Probation, Attendance, Leaves, Performance, Model Settings |
| `employee` | `/employee` | Home, Attendance check-in/out, Leaves, Performance reviews, Notifications |

Candidates sign up at `/register` (the backend creates the account with the `candidate` role). Once onboarding is complete, the candidate is switched to the `employee` role automatically. Staff accounts are created with the seed script, or in the Supabase dashboard by setting `app_metadata.role`.

## Pipeline rules

* **Screening**: on apply, the resume is text-extracted, PII-masked and scored against the job (skills, experience context, years, education). The weights are editable in **Model Settings**.
* **Rounds**: HR → Technical → CEO. A round unlocks only after the previous one scores at least the **promotion threshold** (default 70 = 7.0/10).
* **Combined score** = `resume_weight × match + (1 − resume_weight) × interview avg × 10` (default 40 / 60).
* **CEO round passed** → *Finalist* → **Create Offer** (PDF + email) → candidate accepts → *Hired* → pre-boarding documents → onboarding tasks → employee record + leave balances.
* **Overrides**: HR score corrections are logged. **Retrain from Feedback** fits new weights from them (active learning).

## Setup

### 1. Supabase
1. Create a project, then run the SQL files in `backend/migrations/` **in order** (`000` → `010`) in the SQL editor.
   `010_ats_core.sql` also creates the private `resumes` and `post_hiring_docs` buckets.
2. Copy the project URL, the anon key and the **service_role** key into `backend/.env` (see `backend/.env.example`).

### 2. Backend
```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m spacy download en_core_web_sm
.venv/bin/uvicorn app.main:app --reload --port 8000
```
Open http://localhost:8000/docs for the full API.

**ML models.** The engine expects these paths (override them with `ML_MODELS_DIR` / `ML_DATA_DIR`):
* `app/ml/models/sentence_bert_onnx/` and `app/ml/models/local_qa_model_onnx/`
* `app/ml/data/esco/` (the ESCO v1.2.1 CSVs)

Copy them from `ResumeScreening/models` and `ResumeScreening/data/ESCO dataset…`, or rebuild the Sentence-BERT model with `python -m app.ml.models.setup_sentence_bert`. Models load lazily on the first scoring call. **Model Settings → Warm up models** preloads them.

OCR for scanned resumes is optional: `pip install -r requirements-ocr.txt`.

### 3. Seed test data (optional)
```bash
cd backend
.venv/bin/python -m scripts.seed --cvs ../ResumeScreening/TestCvs/new
```
This creates one account per role (`*@recruito.test`), three published jobs and scored applications from the sample CVs. Credentials are written to `backend/seed_accounts.local.md`, which is gitignored.

### 4. Frontend
```bash
cd frontend
cp .env.local.example .env.local   # fill in Supabase URL + anon key
npm install
npm run dev
```
Open http://localhost:3000.

### Docker
```bash
NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… docker compose up --build
```

## Tests
```bash
cd backend && .venv/bin/python -m pytest
cd frontend && npm run build   # type-check + lint + build
```

## Configuration reference

| Setting | Where | Default |
|---|---|---|
| Scoring weights, resume/interview split, promotion threshold, auto-email | Model Settings (`system_settings` table) | 30/50/10/10, 40/60, 70, on |
| Gemini model | `GEMINI_MODEL` | `gemini-3.5-flash` |
| SMTP | `SMTP_*` (if unset, emails are logged instead of sent) | — |
| Attendance office hours | `attendance_policy` table / API | 09:00 + 15 min, Asia/Karachi |
