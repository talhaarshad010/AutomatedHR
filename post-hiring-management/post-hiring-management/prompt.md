# Recruito Post-Hiring Management: Comprehensive Development Prompts & Notes

This document contains 44 detailed prompts designed to be fed to an AI coding assistant (or used as a step-by-step developer checklist) to build the Post-Hiring Management module for the Recruito ATS. 

**Updated Architecture Stack (Aligned with ResumeScreening Module):**
- **Backend API:** Python (3.10) & FastAPI
- **Database & Auth:** Supabase (PostgreSQL & JWT Authentication)
- **Frontend:** Next.js 14.2.3 (TypeScript, Tailwind CSS, shadcn/ui, Recharts)
- **Infrastructure:** Docker & Docker Compose

---

## 🤖 AI Pre-Prompts & System Instructions

Before feeding the Phase 1 prompts to your AI assistant, start a new chat and paste the following **System Instructions** to configure its behavior. This prevents hallucinations and ensures enterprise-grade code quality.

> **System Prompt / Initial Instructions:**
> "You are an expert full-stack developer pair programming with me to build the 'Post-Hiring Management' module for an ATS called Recruito. 
> 
> **CRITICAL RULES TO FOLLOW AT ALL TIMES:**
> 1. **Do Not Hallucinate:** Do not invent third-party libraries, functions, or imports that do not exist. Stick strictly to the standard documentation of FastAPI, Next.js 14, and Supabase.
> 2. **Tech Stack Adherence:** Write backend code exclusively in Python 3.10+ (FastAPI) and frontend code in Next.js 14.2+ (App Router, TypeScript, Tailwind CSS, shadcn/ui).
> 3. **Modular & Clean Code:** Follow SOLID principles. Keep functions small, single-purpose, and modular. Do not write massive monolithic files.
> 4. **Type Safety:** Always use Pydantic for Python data validation and strict TypeScript interfaces/types for the frontend. Avoid using `any` or `@ts-ignore`.
> 5. **No Placeholders:** Write complete, functional code. Do not leave lazy `// TODO: implement this` comments. Write the actual implementation.
> 6. **Error Handling:** Always include proper `try/except` blocks in Python and `try/catch` with Error Boundaries in React. Return meaningful HTTP status codes.
> 7. **Security:** Never hardcode secrets. Always use environment variables for Supabase keys and database URLs.
> 
> I will now provide you with step-by-step prompts. Acknowledge these rules with 'Ready to build Recruito!' and wait for my first prompt."

---

## Phase 1: Inspection & Integration Strategy

**Prompt 1: Initial Service Setup & Anchor Connection**
> "In our FastAPI backend project, create a new router (`APIRouter`) module for `post_hiring`. We need to map our new Post-Hiring module to the existing ATS. Review the existing `candidate` table schema in our Supabase database. We will use this as our 'Bridge Entity'. Create a conceptual plan for how we will link the new `employee` table to the `candidate` table using a 1-to-1 foreign key relationship without duplicating personal data like name, email, or phone number. Write the initial FastAPI router configuration."
> 
> 💡 **Developer Note:** Ensure the foreign key mapping allows for seamless joins. 
> ⚠️ **WARNING:** Do not duplicate candidate PII (Personally Identifiable Information) in the employee table. If a candidate updates their email, it should reflect across the ATS and the Employee profile simultaneously.

**Prompt 2: Expanding Auth & RBAC (FastAPI Dependencies)**
> "We need to expand our authentication in FastAPI to support Post-Hiring roles using Supabase JWTs. Update our role definitions to include four new roles: 'HR Admin', 'Hiring Manager', 'IT/Admin', and 'Employee'. Write a FastAPI dependency `get_current_hr_admin` and `get_current_employee` that decode the Supabase Auth token, check the user's role, and restrict access for our endpoints."
>
> 💡 **Developer Note:** Use `Depends()` in FastAPI to inject these roles efficiently. 
> ⚠️ **WARNING:** Ensure you handle expired JWTs gracefully. The frontend should automatically refresh the token or redirect to login. Do not leak stack traces on 401/403 errors.

**Prompt 3: Frontend Component Audit & Strategy**
> "In the Next.js 14 frontend (`ui` directory), we want to ensure UI/UX consistency with the existing Recruito ATS using Tailwind CSS and shadcn/ui. List out the standard components we should reuse (e.g., standard tables, KPI cards, modal wrappers, and sidebars). Create a base layout component for the `/post-hiring` route group that inherits the global sidebar but adds a secondary navigation menu specific to post-hiring (Dashboard, Offers, Onboarding, Employees, Operations)."
>
> 💡 **Developer Note:** Leverage Next.js nested layouts (`layout.tsx`). Keep the secondary navigation responsive (collapsible on mobile).

**Prompt 4: Setting up the Frontend Routing**
> "Update the Next.js App Router configuration to include the new namespace `/post-hiring`. Create placeholder `page.tsx` files for `Dashboard`, `OfferManagement`, `OnboardingKanban`, `EmployeeDirectory`, and `AttendanceLog`. Connect these to the new routes ensuring they are protected by a client-side authentication wrapper checking for HR/Manager roles via Supabase Auth."
>
> 💡 **Developer Note:** Protect these routes using Next.js Middleware (`middleware.ts`) to prevent UI flickering before redirecting unauthorized users.

---

## Phase 1.5: Core Infrastructure (New Additions)

**Prompt 5: Pydantic Models & Data Validation**
> "Before writing the API routes, create a `schemas.py` file in the FastAPI project. Write the Pydantic models (Schemas) for `Offer`, `DocumentVerification`, `OnboardingTask`, `Employee`, `Probation`, `Attendance`, and `LeaveRequest`. Include both `Create` and `Response` schemas for each, ensuring data validation (e.g., salary > 0, end_date > start_date)."
>
> 💡 **Developer Note:** Utilize Pydantic `Field` validators heavily. 
> ⚠️ **WARNING:** Be strict with date formats (`YYYY-MM-DD`). Mismatched timezones between the frontend and database will cause severe bugs in attendance tracking.

**Prompt 6: Supabase Storage Configuration & Upload Logic**
> "We need to handle document uploads (CNICs, Degrees). Write a setup script or instructions to configure a Supabase Storage Bucket named `post_hiring_docs`. Then, create a FastAPI endpoint `@router.post("/documents/upload")` using `UploadFile` that securely uploads the file to this bucket, generates a public/signed URL, and returns it."
>
> 💡 **Developer Note:** Use signed URLs that expire rather than public URLs to protect sensitive PII documents.
> ⚠️ **WARNING:** Enforce strict file size limits (e.g., max 5MB) and type validation (only `.pdf`, `.png`, `.jpg`) *before* streaming to Supabase to prevent malicious uploads.

**Prompt 7: Dynamic PDF Generation Engine (Offers)**
> "When an offer is generated, we need to create a physical document. Write a Python utility function using `ReportLab` or `pdfkit` that takes candidate details (name, role, salary, joining date) and generates a formatted PDF Offer Letter. The function should save this PDF to the Supabase Storage bucket and return the URL."
>
> 💡 **Developer Note:** Create a base HTML/CSS template and render it to PDF. Ensure standard font embedding so the PDF renders uniformly across all devices.

**Prompt 8: Email & Notification Integration**
> "Set up an email service integration (using a library like `resend-python` or standard `smtplib`). Write a utility function `send_notification_email(to_email, subject, template_name, context_dict)`. Create HTML templates for 'Offer Received', 'Document Rejected', and 'Probation Review Reminder'."
>
> ⚠️ **WARNING:** Never execute this function synchronously in an API endpoint. Always offload email dispatch to FastAPI's `BackgroundTasks` so the user doesn't experience hanging loading screens.

---

## Phase 2: Database Schema (Supabase PostgreSQL)

*Note: You can use raw Supabase SQL migrations or an ORM like SQLAlchemy/SQLModel depending on your backend setup.*

**Prompt 9: Building the Offer Table**
> "Create the database schema (SQL migration) for the `offer` table. It must have a foreign key to the existing `candidate` table. Include fields: `salary` (NUMERIC), `joining_date` (DATE), `document_url` (TEXT), `status` (VARCHAR/Enum: Draft, Sent, Accepted, Rejected), and `expiry_date` (DATE). Add appropriate timestamps (`created_at`, `updated_at`)."
>
> 💡 **Developer Note:** Add a constraint to ensure a candidate cannot have more than one 'Sent' or 'Accepted' offer at a time.

**Prompt 10: Building the Document Verification Table**
> "Create the `document_verification` table. It should link to the `candidate` table. Add fields: `document_type` (Enum: CNIC, Resume, Degree, Other), `file_url` (TEXT), `verification_status` (Enum: Pending, Verified, Rejected), and `hr_remarks` (TEXT, optional). Add a unique constraint for `(candidate_id, document_type)` so a candidate has only one active record per document type."
>
> 💡 **Developer Note:** Use Supabase Enum types to ensure database-level consistency.

**Prompt 11: Building the Onboarding Task Table**
> "Create the `onboarding_task` table. It must link to the `candidate` table and also have an `assigned_user_id` (FK to the auth `users` table). Include fields: `task_name` (VARCHAR), `category` (Enum: HR, IT, Manager, Employee), `due_date` (DATE), `status` (Enum: Pending, In Progress, Completed), and `completion_date` (DATE, nullable)."
>
> ⚠️ **WARNING:** Index `candidate_id` and `assigned_user_id` heavily, as this table will be queried constantly for the Kanban board.

**Prompt 12: Building the Core Employee Table**
> "Create the central `employee` table. Crucially, this must have a UNIQUE foreign key to `candidate` to enforce a 1-to-1 relationship. Add fields: `employee_id` (VARCHAR, unique identifier like EMP-1001), `department` (VARCHAR), `designation` (VARCHAR), `joining_date` (DATE), `employment_type` (Enum: Full-Time, Part-Time, Contract), and `status` (Enum: Active, Probation, Terminated)."
>
> 💡 **Developer Note:** Implement a sequence or trigger to auto-increment the `employee_id` safely to prevent race conditions when hiring multiple people at once.

**Prompt 13: Building the Probation Table**
> "Create the `probation` table linked to the `employee` table via a foreign key. Add fields: `start_date` (DATE), `end_date` (DATE), `manager_feedback` (TEXT, optional), `hr_feedback` (TEXT, optional), and `final_status` (Enum: Pending, Confirmed, Extended, Terminated)."
>
> 💡 **Developer Note:** Ensure `end_date` defaults to exactly 3 or 6 months after the `start_date` via a DB default or API logic.

**Prompt 14: Building Attendance and Leave Tables**
> "Create three operational tables: `attendance`, `leave_balance`, and `leave_request`. 
> 1. `attendance` links to `employee`. Fields: `date`, `check_in_time`, `check_out_time`, `status` (Enum: Present, Absent, Late, Leave).
> 2. `leave_balance` links to `employee`. Fields: `leave_type` (Enum: Sick, Casual, Annual), `total_allocated` (INT), `used` (INT), `remaining` (INT).
> 3. `leave_request` links to `employee`. Fields: `start_date`, `end_date`, `leave_type`, `reason`, `status` (Enum: Pending, Approved, Rejected)."
>
> ⚠️ **WARNING:** `leave_balance.remaining` must be strictly managed to prevent negative values. Consider using PostgreSQL constraints (`CHECK (remaining >= 0)`).

**Prompt 15: Database Migrations, RLS, & Audit Logging**
> "Compile the SQL migration scripts to apply all tables. Implement Row-Level Security (RLS) policies so candidates/employees can only select/view their own records, while HR Admins have full access. Additionally, create an `audit_log` table (actor_id, action, target_table, target_id, timestamp) and a Postgres trigger to log critical updates (like Offer Accepted or Leave Approved)."
>
> 💡 **Developer Note:** RLS is critical for security. Do not rely entirely on the FastAPI backend to filter data; enforce it at the Supabase table level. 

---

## Phase 3: Backend API Structure (FastAPI)

**Prompt 16: Dashboard KPIs API**
> "Create a FastAPI endpoint `@router.get("/dashboard-kpis")`. It should return a JSON aggregation of: total active employees, total pending offers, candidates in the onboarding phase, and the number of pending leave requests. Write the efficient Supabase Python Client (or SQLAlchemy) queries to aggregate this data. Use a Pydantic model for the response schema."
>
> 💡 **Developer Note:** Use SQL `COUNT()` aggregations rather than fetching all rows and counting the array length in Python to conserve memory.

**Prompt 17: Offers API Endpoint (Corrected Transaction & Email Architecture)**
> "Create the FastAPI endpoints for `/offers`. Support GET (list all offers, accept query params for filtering by status), and POST (create a new offer). In the POST endpoint, implement the following corrected workflow:
>
> 1. Validate the candidate and offer data.
> 2. Generate the Offer Letter PDF using the utility created earlier.
> 3. Upload the PDF to the private Supabase Storage bucket.
> 4. Create the offer database record with the persistent `storage_path` (not an expiring signed URL).
> 5. Commit the database transaction only after steps 2–4 succeed.
> 6. After the offer record is successfully committed, dispatch the email using FastAPI `BackgroundTasks`.
> 7. Do NOT make the API request wait for email delivery.
> 8. If email delivery fails, do NOT delete or roll back the successfully created offer.
> 9. Instead, log the email failure and maintain an `email_delivery_status` field on the offer record (Pending, Sent, Failed).
> 10. Allow email delivery to be retried via a separate endpoint without creating a duplicate offer.
> 11. Generate a fresh signed URL on-demand whenever the offer PDF is requested."
>
> ⚠️ **WARNING:** Do NOT treat external email delivery as part of the database transaction — an external email service cannot be rolled back by a PostgreSQL transaction. PDF generation failure should prevent creation of an incomplete offer. Database failure must not result in an email being sent. Email failure must not invalidate a successfully created offer. Supabase service-role credentials must remain server-side only.
>
> 💡 **Developer Note:** Add a `POST /offers/{offer_id}/resend-email` endpoint for retrying failed email deliveries without duplicating the offer record.

**Prompt 18: Documents API Endpoint (HR Verification)**
> "Create the API endpoint `@router.patch("/documents/{document_id}")`. Support GET to list documents for a specific candidate, and PATCH to update the `verification_status` and `hr_remarks`. Use the `get_current_hr_admin` dependency to ensure that only HR admins can set the status to 'Verified'."
>
> 💡 **Developer Note:** Always return the updated object in the PATCH response to immediately update the frontend state.

**Prompt 19: Candidate Pre-Boarding Self-Service API**
> "Create endpoints dedicated to the candidate: `@router.get("/pre-boarding/{candidate_id}")` to allow a candidate to securely fetch their offer status and PDF URL. Then create `@router.post("/pre-boarding/{candidate_id}/upload")` which accepts a file upload (CNIC/Degree), saves it to Supabase Storage, and automatically inserts/updates a 'Pending' record in the `document_verification` table for HR to review."
>
> ⚠️ **WARNING:** Verify that the currently authenticated user's ID matches the `{candidate_id}` parameter. Candidates must never be able to upload documents to another candidate's profile.

**Prompt 20: Onboarding Tasks API Endpoint**
> "Create FastAPI endpoints for `/onboarding-tasks`. Support GET to list tasks (allow filtering by `assigned_user_id` and `status`). Support PATCH to update a task's status. Include custom logic in the PATCH controller that checks if the candidate has reached 100% completion (all tasks 'Completed') and returns a specific flag in the JSON response."
>
> 💡 **Developer Note:** Cache the task status logic where possible or index the `status` column to optimize the 100% completion check.

**Prompt 21: Employee Directory API**
> "Create the `@router.get("/directory")` endpoint. It should fetch data joining the `employee` table with the `candidate` table to pull the employee's name and email alongside `employee_id`, `department`, and `designation`. Add search filters (Query parameters) for name and department."
>
> 💡 **Developer Note:** Implement pagination (`limit` and `offset`) from the very beginning. The directory will become slow as the company scales if fetched entirely.

**Prompt 22: Employee Profile Master Endpoint**
> "Create a comprehensive `@router.get("/profile/{employee_id}")` endpoint. Use `asyncio.gather` (if using async clients) to fetch all data for a specific employee in parallel: Candidate details, Employment details, active Probation status, current Leave Balances, and the last 30 days of Attendance logs. Aggregate them into a single Pydantic response model."
>
> ⚠️ **WARNING:** Ensure you handle potential `None` or missing records gracefully (e.g. if the probation record hasn't been generated yet).

**Prompt 23: Probation Review API**
> "Create a `@router.patch("/probation/{probation_id}/review")` endpoint. This should allow a Hiring Manager to submit `manager_feedback` and an HR Admin to submit `hr_feedback` and update the `final_status`. Restrict which fields can be updated based on the user's role."
>
> 💡 **Developer Note:** Use Pydantic's `exclude_unset=True` to only update fields that were actually provided in the request payload.

**Prompt 24: Attendance Check-in/Check-out API (Corrected — Configurable Policy)**
> "Create POST endpoints for `/attendance/check-in` and `/check-out`. Do NOT hardcode `09:00 AM` directly inside the attendance logic. Instead, implement a configurable attendance policy.
>
> **Attendance Policy Configuration:**
> Create or extend a configuration (database table or settings) containing:
> - `office_start_time` (e.g., 09:00 AM)
> - `grace_period_minutes` (e.g., 15 minutes)
> - `office_timezone` (configurable per organization, e.g., Asia/Karachi)
>
> **Check-in Logic:**
> 1. Retrieve the configured attendance policy.
> 2. Use the server-side timestamp (`datetime.now()`), NOT a timestamp provided by the frontend.
> 3. Convert the timestamp using the configured timezone.
> 4. Calculate the allowed check-in cutoff: `office_start_time + grace_period_minutes`.
> 5. If check-in is at or before the cutoff → status = 'Present'.
> 6. If check-in is after the cutoff → status = 'Late'.
> 7. Store the actual server-side check-in timestamp.
>
> The check-out endpoint should update today's record with the `check_out_time`.
>
> **HR Admin Settings:**
> Create an endpoint for HR Admins to configure the attendance policy (office start time, grace period, timezone). Only HR Admins can modify these settings. Validate that grace period cannot be negative and time formats are correct.
>
> **Frontend:**
> Display the current attendance policy in HR/Admin settings. For employees, optionally show: 'Office starts at [configured time] • Grace period: [configured minutes]' using actual configured values."
>
> ⚠️ **WARNING:** Always rely on the server timestamp for check-ins, NOT a timestamp provided by the frontend payload, as users can easily manipulate their system clock. Handle timezone conversions consistently between FastAPI and PostgreSQL/Supabase. Employees must never be able to manipulate their own attendance status or submit a fake check-in timestamp. Do not leave `09:00 AM` hardcoded anywhere in attendance logic.
>
> 💡 **Developer Note:** Example calculation — if `office_start_time` = 09:00 AM and `grace_period_minutes` = 15, then check-in at 09:14 AM = Present, check-in at 09:16 AM = Late.

**Prompt 25: Leave Management API**
> "Create GET and POST endpoints for `/leaves`. POST is for employees to submit requests (validate via Pydantic against their `leave_balance`). Add a specific route `@router.post("/leaves/{leave_id}/approve")` for HR/Managers to approve/reject. When approved, write a database transaction/RPC in Supabase to deduct from the `remaining` balance in `leave_balance` safely."
>
> 💡 **Developer Note:** Use PostgreSQL transactions (or Supabase RPCs) to prevent a race condition where double-clicking 'Approve' deducts leave days twice.

**Prompt 26: Analytics APIs**
> "Create two analytics endpoints: `@router.get("/analytics/hiring-funnel")` (calculates conversion rates: total applicants vs total accepted offers) and `@router.get("/analytics/attendance-trends")` (returns data formatted for a Recharts line chart showing daily absenteeism and late arrivals over the last 30 days)."
>
> 💡 **Developer Note:** Format the response *exactly* as Recharts expects it (an array of objects) to reduce parsing logic on the frontend.

---

## Phase 4: Frontend Application Structure (Next.js & shadcn/ui)

**Prompt 27: Frontend API Client Layer**
> "Before building the UI, create an API utility folder (`/lib/api`) in Next.js. Set up an Axios instance (`apiClient.ts`) with interceptors that automatically attach the Supabase Auth JWT to headers. Create reusable data fetching hooks or functions (e.g., `useOffers()`, `fetchDashboardKPIs()`) to keep our React components clean."
>
> ⚠️ **WARNING:** If Server-Side Rendering (SSR), ensure the Axios instance retrieves the token securely from HTTP-only cookies, not just `localStorage`.

**Prompt 28: KPI Cards and Dashboard UI**
> "Using Next.js, Tailwind CSS, and shadcn/ui components (Card), build the `PostHiringDashboard` page. Fetch data from the `/dashboard-kpis` API using Axios. Create reusable `KPICard` components with Lucide icons to display Total Employees, Pending Offers, and Onboarding Candidates. Ensure a premium, modern design."
>
> 💡 **Developer Note:** Implement `react-countup` to animate the numbers on load for a premium "Wow Factor".

**Prompt 29: Offer Management UI**
> "Build the `OfferManagement` page. Create a data table (using shadcn/ui Table or TanStack Table) displaying all candidates with offers. Include a status badge component. Add a 'Generate Offer' modal (using shadcn/ui Dialog) that contains a React Hook Form (with zod validation) to input salary, joining date, and expiry date, connecting to the POST `/offers` API."
>
> 💡 **Developer Note:** Use `zod` schema to enforce that the expiry date is *after* the current date to prevent bad inputs.

**Prompt 30: Document Viewer Modal (HR View)**
> "Build a reusable `DocumentViewer` component. It should take a Supabase Storage URL prop and render a PDF (using `react-pdf`) or Image preview. Integrate this into an HR view where HR can click a candidate's uploaded document, view it in a Dialog, and click 'Approve' or 'Reject', triggering the PATCH `/documents/{id}` API."
>
> ⚠️ **WARNING:** Ensure the modal handles loading states while the PDF downloads. Include fallback UI if the file type is unreadable.

**Prompt 31: Candidate Pre-Boarding Portal UI (Self-Service)**
> "Build a dedicated `PreBoardingPortal` page restricted to logged-in candidates. It should display a personalized welcome message and let them download their PDF Offer Letter. Crucially, implement a drag-and-drop file upload zone (using `react-dropzone`) where candidates can upload their CNIC and Degree files, directly triggering our `/pre-boarding/{id}/upload` API to submit documents to HR."
>
> 💡 **Developer Note:** Show a clear upload progress bar. Ensure users get clear visual feedback when HR approves or rejects a document.

**Prompt 32: Onboarding Kanban Board**
> "Build the `OnboardingKanban` page. Using a drag-and-drop library (like `@hello-pangea/dnd` or `dnd-kit`), create a Kanban board with three columns: 'Pending', 'In Progress', and 'Completed'. Fetch tasks from the API and allow IT/HR users to drag task cards to update their status."
>
> ⚠️ **WARNING:** Implement optimistic UI updates when a card is dragged, but revert it back to its original column if the FastAPI PATCH request fails.

**Prompt 33: Employee Directory View**
> "Build the `EmployeeDirectory` page. Create a sleek grid view of 'Employee Cards' displaying their avatar (shadcn/ui Avatar), name, designation, and department. Add a search bar at the top and filter dropdowns (shadcn/ui Select). Fetch data from the `/directory` API. Clicking a card should route to the dynamic `/post-hiring/employees/[id]` page."
>
> 💡 **Developer Note:** Use debouncing on the search bar input so you don't spam the backend API with a request on every single keystroke.

**Prompt 34: Massive Employee Profile Page**
> "Build the `EmployeeProfile` page (`app/post-hiring/employees/[id]/page.tsx`). This page should use shadcn/ui Tabs to switch between views: 'Overview', 'Documents', 'Attendance', and 'Probation'. Fetch all data from the master `/profile/{id}` API and distribute it to these sub-components."
>
> 💡 **Developer Note:** Lazy load the 'Attendance' and 'Probation' tabs components using `next/dynamic` so the page renders instantly.

**Prompt 35: Attendance & Leave UI**
> "Build `AttendanceLog` with a large data table showing daily logs. Then, build `LeaveManagement`. This page should feature a split view: Employee view (a form to request leave and KPI boxes showing their leave balances) and HR View (a list of pending leave requests with Approve/Reject buttons)."
>
> ⚠️ **WARNING:** Ensure the date picker in the leave request form explicitly disables selecting weekends and past dates.

**Prompt 36: Analytics Charts Integration**
> "Using Recharts, build `HRAnalytics`. Implement a Funnel Chart using the data from `/analytics/hiring-funnel` and a dynamic Line Chart for `/analytics/attendance-trends`. Ensure the charts use the curated color palette defined in our Tailwind config for a premium look."
>
> 💡 **Developer Note:** Make the charts responsive. Handle empty states gracefully (e.g. "No attendance data available for this month").

---

## Phase 5: The FYP "Wow Factor" (Automation via Supabase Webhooks & FastAPI Background Tasks)

**Prompt 37: The Offer Trigger (Supabase Webhook)**
> "In Supabase, configure a Database Webhook that listens for updates to the `offer` table. When an offer's `status` changes to 'Accepted', it hits a FastAPI webhook endpoint `@router.post("/webhooks/offer-accepted")`. The FastAPI endpoint should trigger a notification to the candidate directing them to the Pre-Boarding portal, and update the Candidate's status to 'Documents Pending'."
>
> ⚠️ **WARNING:** Secure your FastAPI webhook endpoint so it only accepts payloads signed by Supabase (using a shared webhook secret).

**Prompt 38: The Onboarding Trigger**
> "Implement automation logic in FastAPI triggered when a document is verified by HR. Check if all mandatory documents for the candidate are now 'Verified'. If true, automatically insert three `onboarding_task` records (e.g., 'Setup Email', 'Allocate Laptop', 'HR Orientation') into Supabase and assign them to the default IT and HR user IDs."
>
> 💡 **Developer Note:** Use `asyncio` to insert these three records concurrently rather than sequentially.

**Prompt 39: The Employee Creation Engine (Core Automation)**
> "Implement an endpoint/webhook for `onboarding_task` updates. Every time a task is completed, check if all tasks for that candidate are now 'Completed'. If true, automatically instantiate and save a new `employee` record. Auto-generate a unique `employee_id` (e.g., 'EMP-1001'), map the department based on the Candidate's applied job, and set status to 'Probation'."
>
> ⚠️ **WARNING:** Wrap this logic in a strict lock or transaction. If two tasks are marked completed at the exact same millisecond, you risk creating duplicate `employee` records.

**Prompt 40: The Attendance Pre-fill Engine**
> "Implement automation for the `leave_request` table. When a leave request is marked as 'Approved', write a FastAPI BackgroundTask that loops through the dates from `start_date` to `end_date` (excluding weekends) and creates an `attendance` record with the status 'Leave' for the employee, ensuring they aren't accidentally marked absent."
>
> 💡 **Developer Note:** Batch insert the attendance records into PostgreSQL instead of looping and inserting them one by one.

**Prompt 41: Probation Expiry Notification Logic**
> "Write a Python script (scheduled via Cron in Docker or Supabase `pg_cron`) that queries for `probation` records where `end_date` is exactly 7 days from today and `final_status` is 'Pending'. The script should generate an automated system notification or send an email to the Hiring Manager reminding them to submit the probation review."
>
> ⚠️ **WARNING:** Ensure the Cron job only executes once per day. Flag records as 'notified' to prevent spamming the manager with identical emails.

---

## Phase 6: Development Roadmap & Polish

**Prompt 42: System Integration Testing Strategy**
> "Now that the backend and frontend are built, write an integration test plan (using Pytest for FastAPI and Cypress for Next.js). Describe step-by-step how we will test the automated funnel: Candidate accepts offer -> Documents are uploaded via Pre-Boarding portal and verified -> IT/HR completes onboarding tasks -> Employee profile is automatically generated -> Employee requests leave and is approved."
>
> 💡 **Developer Note:** Set up a separate testing database so Cypress scripts do not corrupt production analytics.

**Prompt 43: Post-Hiring Module API Documentation**
> "Using FastAPI's built-in Swagger/OpenAPI features, configure detailed API documentation. Add descriptions, response models, and example payloads to all endpoints under the `/post_hiring` router so the frontend team can easily consume the APIs."
>
> 💡 **Developer Note:** Ensure your Pydantic schemas include `Config` classes with `schema_extra` examples to make the Swagger docs highly readable.

**Prompt 44: Aesthetic & UX Polish**
> "Review the overall Next.js frontend codebase. Apply micro-interactions to all buttons (hover scaling). Ensure all loading states are handled with React Suspense or Skeleton components rather than blank pages. Add Toast notifications (using shadcn/ui `use-toast` or `sonner`) for all API POST/PATCH requests (e.g., 'Document Uploaded Successfully'). Ensure the typography and spacing reflect a premium ATS interface."
>
> ⚠️ **WARNING:** Don't overuse animations. Stick to subtle, sub-300ms transitions on state changes to maintain a professional, snappy feel.

---

## Phase 7: Advanced Features & Final Integration

**Prompt 45: Employee Performance Management**
> "Extend the Post-Hiring module with Employee Performance Management. Inspect and reuse the existing `employee`, `candidate`, `probation`, authentication, RBAC, and frontend/backend architecture. Do not rebuild existing structures.
>
> **Database:**
> Create a `performance_review` table linked to `employee`. Include fields: `id` (UUID), `employee_id` (FK), `reviewer_id` (FK to auth users), `review_period_start` (DATE), `review_period_end` (DATE), `review_type` (Enum: Probation, Quarterly, Annual, Ad Hoc), `overall_rating` (INT, 1–5), `manager_feedback` (TEXT), `employee_feedback` (TEXT), `goals` (TEXT), `achievements` (TEXT), `areas_for_improvement` (TEXT), `status` (Enum: Draft, Pending, Submitted, Acknowledged), `created_at`, `updated_at`. Add proper indexes, foreign keys, and constraints. Validate rating between 1 and 5.
>
> **Rating System:** 1 = Needs Improvement, 2 = Below Expectations, 3 = Meets Expectations, 4 = Exceeds Expectations, 5 = Outstanding.
>
> **API Endpoints:**
> - `POST /performance-reviews` — Create performance review
> - `GET /performance-reviews?employee_id=` — List employee reviews
> - `GET /performance-reviews/{id}` — Get specific review
> - `PATCH /performance-reviews/{id}` — Update draft review
> - `POST /performance-reviews/{id}/submit` — Submit review
> - `POST /performance-reviews/{id}/acknowledge` — Employee acknowledgement
> - `PATCH /performance-reviews/{id}/employee-feedback` — Employee feedback
>
> **RBAC:** HR Admin → full access. Hiring Manager → review authorized employees only. Employee → view own completed reviews and submit acknowledgement/feedback. Unauthorized users → 403.
>
> **Frontend:**
> Add a 'Performance' tab/section to the Employee Profile page (`/post-hiring/employees/[id]`). Include: Performance overview, current rating display (use attractive star/circular rating visuals or progress indicators), review history table, goals & achievements sections, manager & employee feedback, areas for improvement, review status badges, and action buttons for Create/Submit/Acknowledge Review.
>
> **Integration:** When an employee completes probation and is confirmed, HR/Manager should be prompted to create the first formal performance review. Do not generate fake performance scores — use real database data."
>
> 💡 **Developer Note:** Use shadcn/ui components (Card, Tabs, Badge, Progress) for the performance UI. Consider a radar chart (Recharts) for multi-dimensional rating visualization.
>
> ⚠️ **WARNING:** Ensure employees cannot modify their own ratings or manager feedback. Only acknowledged reviews should be considered finalized.

**Prompt 46: Employee Lifecycle & Activity Timeline**
> "Implement an Employee Lifecycle and Activity Timeline feature to give HR a complete chronological view of an employee's journey through Recruito. Inspect and reuse existing tables: `candidate`, `offer`, `document_verification`, `onboarding_task`, `employee`, `probation`, `attendance`, `leave_request`, `performance_review`, and `audit_log`. Do not duplicate existing data unnecessarily.
>
> **Employee Lifecycle:**
> Represent the employee journey as stages: Candidate → Offer Sent → Offer Accepted → Pre-Boarding → Documents Verified → Onboarding → Employee Created → Probation → Confirmed → Active Employee → Terminated/Exited. Lifecycle status should be derived from actual database records wherever possible — do not create fake lifecycle states.
>
> **Activity Timeline:**
> Create a reusable Employee Activity Timeline displaying events: Offer generated, Offer accepted/rejected, Document uploaded, Document verified/rejected, Onboarding task created/completed, Employee record created, Probation started/reviewed, Employee confirmed, Leave requested/approved/rejected, Performance review submitted, and important employee updates. Each event should contain: event title, description, timestamp, actor/user (where available), status/event icon, and related record link where applicable.
>
> **API:**
> Create `GET /profile/{employee_id}/timeline` returning events chronologically. Optimize queries and avoid unnecessary database requests. If the existing `audit_log` table can safely support the timeline, reuse it rather than creating duplicate logging.
>
> **Frontend:**
> Add an 'Activity' or 'Timeline' tab to the Employee Profile page (`/post-hiring/employees/[id]`). Use a vertical timeline layout with Lucide icons, status indicators, proper date/time formatting, loading skeleton, empty state, and error state. Also add a compact lifecycle progress indicator (stepper-style) showing the employee's current stage prominently on the profile overview."
>
> 💡 **Developer Note:** Use a union query or multi-table aggregation to build the timeline from real data across tables. Consider pagination or virtual scrolling for employees with long histories.
>
> ⚠️ **WARNING:** Employees can only view their own permitted activity. HR Admins have full access. Hiring Managers only access authorized employees. Do not expose sensitive audit data (like other employees' actions) to unauthorized roles.

**Prompt 47: Notification Center & Alerts**
> "Implement a centralized Notification Center for Recruito Post-Hiring. The existing system already contains email/background notification functionality — extend the system with in-app notifications instead of creating a completely separate notification architecture.
>
> **Notification Types Supported:**
> Offer Accepted, Offer Rejected, Document Uploaded, Document Verified, Document Rejected, Onboarding Task Assigned, Onboarding Task Completed, Onboarding Completed, Leave Request Submitted, Leave Approved, Leave Rejected, Probation Review Due, Probation Review Submitted, Performance Review Submitted, Employee Successfully Onboarded.
>
> **Database:**
> Create a `notification` table: `id` (UUID), `recipient_user_id` (FK), `notification_type` (VARCHAR/Enum), `title` (VARCHAR), `message` (TEXT), `related_entity_type` (VARCHAR, nullable), `related_entity_id` (UUID, nullable), `is_read` (BOOLEAN, default false), `created_at` (TIMESTAMPTZ), `read_at` (TIMESTAMPTZ, nullable). Add indexes on `recipient_user_id`, `is_read`, and `created_at`.
>
> **API Endpoints:**
> - `GET /notifications` — Get current user's notifications (paginated)
> - `GET /notifications/unread-count` — Get unread notification count
> - `PATCH /notifications/{id}/read` — Mark notification as read
> - `POST /notifications/mark-all-read` — Mark all notifications as read
>
> Users must never access another user's notifications.
>
> **Automatic Notification Triggers:**
> Integrate with existing workflows using FastAPI BackgroundTasks/webhook architecture:
> - Offer accepted → Notify HR
> - Document uploaded → Notify HR
> - Probation 7 days from expiry → Notify Hiring Manager
> - Leave submitted → Notify relevant HR/Manager
> - Onboarding completed → Notify HR/stakeholders
> - Performance review submitted → Notify relevant employee/manager
>
> **Frontend:**
> Add a notification bell icon to the main Post-Hiring header/navbar. Include: unread count badge, notification dropdown panel showing recent notifications, read/unread visual distinction, timestamps, and clickable links to related actions. Create a full notifications page at `/post-hiring/notifications` with filter tabs: All, Unread, Read.
>
> **UX:** Include skeleton loading, empty states ('No notifications yet'), error handling, toast feedback on mark-as-read, smooth interactions, and clear unread indicators. Do not generate fake notifications — use real database/API data."
>
> 💡 **Developer Note:** Consider using Supabase Realtime subscriptions to push new notifications to the frontend instantly without polling.
>
> ⚠️ **WARNING:** Enforce RLS so users can only query their own notifications. Do not expose notification content meant for other users. Batch insert notifications when a single event triggers multiple recipients.

**Prompt 48: Final Recruito Post-Hiring Dashboard & Complete UI Integration**
> "This is the final visual and integration stage. Review the entire Post-Hiring implementation created through Prompts 1–47 and transform it into a cohesive, polished, production-style HR/ATS experience suitable for an FYP final demonstration. Do not only describe the UI — implement the changes directly in the existing codebase.
>
> **1. Premium Post-Hiring Dashboard:**
> Redesign `/post-hiring` as a modern HR command center. Include:
> - **Header:** Recruito branding, personalized greeting ('Good morning, HR Admin 👋'), workforce summary, global search, notification icon, user profile, date/filter control.
> - **KPI Cards:** Total Employees, Pending Offers, Active Onboarding, Pending Leave Requests — each with large metric, Lucide icon, trend/change indicator, visual accent, and hover interaction. Fetch from `/dashboard-kpis`.
> - **Hiring Funnel:** Applicants → Shortlisted → Interviewed → Offers Sent → Offers Accepted → Hired. Use `/analytics/hiring-funnel`. Do not hardcode values.
> - **Attendance Overview:** Responsive Recharts chart for Present/Absent/Late using `/analytics/attendance-trends`.
> - **Onboarding Progress:** Completed/In Progress/Pending counts with overall percentage from real onboarding data.
> - **Department Distribution:** Attractive chart (pie/donut) showing employees by department from real employee data.
> - **Pending Actions:** Documents waiting for verification, pending leave requests, probation reviews due, pending onboarding tasks — each clickable, routing to the relevant workflow.
> - **Recent Activity:** Real recent events (offer accepted, document verified, employee onboarded, leave approved, etc.) from the Activity/Audit system.
> - **Quick Actions:** Buttons for Generate Offer, Verify Documents, Add Onboarding Task, View Employees, Review Leaves, Add Employee — each connecting to the correct existing workflow.
> - **Onboarding Task Overview:** Total Tasks, Completed, In Progress, Pending.
>
> **2. Sidebar Navigation:**
> Create a consistent Post-Hiring sidebar with: Dashboard, Offers, Document Verification, Onboarding, Employees, Attendance, Leave Management, Probation, Performance, Analytics, Notifications, Reports, Settings. Use the existing Recruito global layout — do not create duplicate navigation systems.
>
> **3. Employee Profile Integration:**
> Employee Profile should contain tabs: Overview, Documents, Attendance, Leave, Probation, Performance, Activity Timeline. Show Employee Lifecycle progress prominently.
>
> **4. Visual Design:**
> The final interface must look like a modern SaaS HR product, not a basic admin panel. Use Next.js 14, TypeScript, Tailwind CSS, shadcn/ui, Lucide icons, Recharts. Design: clean white/light background, deep navy/purple Recruito branding, attractive purple/blue/teal/orange accents, soft gradients, rounded cards, subtle shadows, professional typography, strong visual hierarchy, consistent spacing, modern status badges, smooth hover states, responsive design. Color intent: Success → Green/Teal, Warning → Orange, Pending → Purple/Blue, Rejected/Error → Red, Information → Blue. Keep it professional and enterprise-ready, not childish.
>
> **5. UI Consistency:**
> Review every Post-Hiring screen (Dashboard, Offers, Document Verification, Pre-Boarding, Onboarding Kanban, Employee Directory, Employee Profile, Attendance, Leave Management, Probation, Performance, Analytics, Notifications) and ensure they all share: same sidebar, same header, same typography, same card style, same buttons, same status badges, same spacing, same loading/error/empty states.
>
> **6. Loading, Error & Empty States:**
> Every API-driven screen must handle: loading (use Skeleton components), empty data ('No employees yet'), API errors, unauthorized access (403 page), and network failures. Use toast notifications for all mutations.
>
> **7. Responsive Design:**
> Ensure the complete module works on desktop, laptop, tablet, and mobile. Prioritize excellent desktop experience for FYP presentation.
>
> **8. No Fake Data:**
> Do not permanently hardcode dashboard metrics, employee counts, analytics, notifications, activities, or department counts. Connect UI to real backend APIs. If no data exists, show a professional empty state.
>
> **9. End-to-End Integration Verification:**
> Test the complete workflow: Candidate → Offer Generated → Offer Accepted → Pre-Boarding → Documents Uploaded → Documents Verified → Onboarding Tasks Created → Onboarding Completed → Employee Automatically Created → Probation → Employee Confirmed → Attendance/Leave → Performance Review → Analytics/Notifications. Verify frontend/backend communication at every stage.
>
> **10. FYP Presentation Quality:**
> Prioritize: attractive dashboard, smooth navigation, real-data KPIs, interactive charts, employee lifecycle visualization, activity timeline, notification center, clear automation flow, professional HR/ATS appearance. Use subtle animations only, transitions below 300ms."
>
> ⚠️ **WARNING:** Before finishing, check all routes, all APIs, authentication, RBAC, RLS, database relationships, loading states, error handling, responsive behavior, navigation, charts, forms, modals, document uploads, signed URLs, notifications, automation, employee lifecycle, and performance management. Fix obvious bugs and integration problems — do not only report them.
>
> 💡 **Developer Note:** The final deliverable should include: complete file list, feature summary, connected APIs, database tables used, automation workflows, RBAC/security summary, UI/UX improvements, remaining limitations, local run steps, and an end-to-end testing checklist for the FYP demonstration.
