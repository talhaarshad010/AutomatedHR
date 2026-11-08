/**
 * Typed client for the ATS side of the Recruito API:
 * accounts, jobs, applications, interviews, screening, career coach and admin.
 */
import apiClient from "./client";
import { getAccessToken } from "@/lib/supabase";

// ─── Shared types ───────────────────────────────────────────────────

export type JobStatus = "Draft" | "Published" | "Closed";
export type ApplicationStatus =
  | "Applied" | "Screening" | "HR_Round" | "Technical_Round" | "CEO_Round"
  | "Finalist" | "Offered" | "Hired" | "Rejected" | "Withdrawn";
export type RoundType = "HR" | "Technical" | "CEO";
export type RoundStatus = "Scheduled" | "Completed" | "Cancelled";

export interface CustomQuestion {
  id: string;
  question: string;
  required: boolean;
}

export interface JobWeights {
  skills: number;
  experience_context: number;
  years: number;
  education: number;
}

export interface Job {
  id: string;
  req_code: string;
  title: string;
  department: string | null;
  location: string | null;
  work_mode: "Onsite" | "Remote" | "Hybrid";
  employment_type: string;
  salary_min: number | null;
  salary_max: number | null;
  description: string;
  requirements: string[];
  skills: string[];
  min_years: number;
  degree: string | null;
  custom_questions: CustomQuestion[];
  scoring_weights?: JobWeights | null;
  status: JobStatus;
  published_at: string | null;
  created_at: string;
  applicant_count?: number;
  active_applicant_count?: number;
  my_application?: { id: string; status: ApplicationStatus; applied_at: string } | null;
}

export interface RecommendedJob extends Job {
  match_percentage: number;
  matched_skills: string[];
  missing_skills: string[];
}

export type JobInput = Omit<Job, "id" | "req_code" | "status" | "published_at" | "created_at" | "applicant_count" | "active_applicant_count" | "my_application">;

export interface DraftAnalysis {
  quality_score: number;
  skills: string[];
  detected_skills: string[];
  minimum_years_experience: number | null;
  mandatory_degree: string | null;
  checks: Record<string, boolean>;
  suggestions: string[];
}

export interface ScoreComponent {
  score: number;
  weight: number;
}

export interface ScoreBreakdown {
  skills?: ScoreComponent & { matched: string[]; semantic_matched?: string[]; missing: string[] };
  experience_context?: ScoreComponent;
  years_experience?: ScoreComponent;
  education?: ScoreComponent;
  candidate_profile?: ParsedResume;
}

export interface ParsedResume {
  name?: string | null;
  contact?: { email?: string | null; phone?: string | null; linkedin?: string | null; github?: string | null; location?: string | null };
  skills?: string[];
  experience?: { company?: string | null; designation?: string | null; start_date?: string | null; end_date?: string | null; description?: string | null }[];
  education?: { college?: string | null; degree?: string | null; major?: string | null; graduation_year?: string | null }[];
  certifications?: string[];
  projects?: string[];
}

export interface RankedApplication {
  id: string;
  candidate_id: string;
  job_id: string;
  status: ApplicationStatus;
  stage_label: string;
  screening_status: "Pending" | "Processing" | "Completed" | "Failed";
  match_score: number | null;
  combined_score: number | null;
  interview_score: number | null;
  knockout_failed: boolean;
  knockout_reason: string | null;
  applied_at: string;
  updated_at: string;
  candidate_name: string;
  candidate_email: string | null;
  candidate_phone: string | null;
  matched_skills: string[];
  missing_skills: string[];
  rank: number;
  job: { id: string; title: string; req_code: string; department: string | null; location: string | null } | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface InterviewRound {
  id: string;
  application_id: string;
  round_type: RoundType;
  round_label?: string;
  scheduled_at: string;
  duration_minutes: number;
  interviewer_name: string | null;
  meeting_link: string | null;
  notes?: string | null;
  status: RoundStatus;
  transcript?: string | null;
  evaluation?: RoundEvaluation | null;
  score?: number | null;
  passed: boolean | null;
  evaluated_at?: string | null;
  candidate_name?: string;
  candidate_email?: string | null;
  job_title?: string | null;
  req_code?: string | null;
  job_skills?: string[];
  settings?: { promotion_threshold: number; resume_weight: number };
  application?: { id: string; status: ApplicationStatus; match_score: number | null; combined_score: number | null; job_id: string; candidate_id: string };
}

export interface EvidencePoint {
  point?: string | null;
  evidence_from_transcript: string;
  actionable_advice?: string | null;
}

export interface AIEvaluation {
  scores: Record<string, number> & { overall_score: number };
  feedback: {
    executive_summary: string;
    strengths: EvidencePoint[];
    weaknesses: EvidencePoint[];
    detailed_analysis?: string;
    star_method_usage?: string;
  };
  sentiment: { label: string; confidence: number; summary: string };
  correctness: { percentage: number; summary: string };
  insights: { title: string; description: string }[];
  hire_recommendation: string;
}

export interface RoundEvaluation {
  mode: "behavioral" | "technical" | "manual";
  ai?: AIEvaluation;
  keywords?: { matched: string[]; missing: string[]; coverage: number | null };
  talk_ratio?: { interviewer: number; candidate: number };
  word_count?: number;
  notes?: string | null;
}

export interface EvaluationResult {
  round: InterviewRound;
  application: { id: string; status: ApplicationStatus; match_score: number | null; interview_score: number | null; combined_score: number | null };
  threshold: number;
  passed: boolean;
  evaluation?: RoundEvaluation;
}

export interface ActivityEntry {
  id: string;
  application_id: string | null;
  actor_name: string | null;
  category: string;
  event: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ApplicationDetail {
  id: string;
  candidate_id: string;
  job_id: string;
  status: ApplicationStatus;
  stage_label: string;
  screening_status: RankedApplication["screening_status"];
  screening_error?: string | null;
  answers: Record<string, string>;
  resume_filename: string | null;
  match_score?: number | null;
  combined_score?: number | null;
  interview_score?: number | null;
  score_breakdown?: ScoreBreakdown | null;
  explanation?: string | null;
  knockout_failed?: boolean;
  knockout_reason?: string | null;
  rejection_reason?: string | null;
  applied_at: string;
  updated_at: string;
  job: Job;
  candidate: { id: string; first_name: string; last_name: string; email: string; phone: string | null };
  rounds: InterviewRound[];
  next_round: RoundType | null;
  round_labels: Record<RoundType, string>;
  offer: import("./endpoints").Offer | null;
  profile?: { full_name: string; headline: string | null; location: string | null; links: Record<string, string>; skills: string[]; parsed_profile: ParsedResume | null; phone: string | null; cnic: string | null } | null;
  activity?: ActivityEntry[];
  overrides?: { id: string; original_score: number; override_score: number; reason: string | null; created_at: string }[];
}

export interface MyApplication {
  id: string;
  job_id: string;
  status: ApplicationStatus;
  stage_label: string;
  screening_status: string;
  applied_at: string;
  updated_at: string;
  offer_id: string | null;
  job: { id: string; title: string; req_code: string; department: string | null; location: string | null; work_mode: string };
  rounds: Pick<InterviewRound, "id" | "round_type" | "scheduled_at" | "status" | "meeting_link" | "passed">[];
}

export interface SystemSettings {
  weights: { skills: number; experience_context: number; years: number; education: number };
  resume_weight: number;
  promotion_threshold: number;
  auto_email: boolean;
  model_version: string;
  updated_at?: string;
}

export interface EngineStatus {
  models_loaded: string[];
  candidates_scored: number;
  avg_ms_per_candidate: number | null;
  last_scored_at: string | null;
  queue_pending: number;
  screening_failed: number;
  overrides_logged: number;
  smtp_configured: boolean;
  gemini_configured: boolean;
  gemini_model: string;
}

export interface AtsDashboard {
  kpis: {
    total_candidates: number;
    new_this_week: number;
    weekly_change_pct: number | null;
    in_screening: number;
    in_final_rounds: number;
    interviewing: number;
    open_jobs: number;
    draft_jobs: number;
    offers_out: number;
    hired: number;
    avg_match_score: number | null;
    upcoming_interviews: number;
  };
  by_status: Record<string, number>;
  funnel: { stage: string; count: number }[];
  score_distribution: { range: string; count: number }[];
  recent_activity: ActivityEntry[];
}

export interface ResumePreview {
  characters: number;
  name: string | null;
  email: string | null;
  phone: string | null;
  skills: string[];
  experience_count: number;
  education: string[];
}

// ─── Accounts ───────────────────────────────────────────────────────

export async function previewResume(file: File, onProgress?: (pct: number) => void): Promise<ResumePreview> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.post<ResumePreview>("/auth/resume-preview", form, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)),
  });
  return data;
}

export async function registerCandidate(input: {
  full_name: string; email: string; password: string; cnic?: string; phone?: string; resume?: File | null;
}): Promise<{ user_id: string; email: string }> {
  const form = new FormData();
  form.append("full_name", input.full_name);
  form.append("email", input.email);
  form.append("password", input.password);
  if (input.cnic) form.append("cnic", input.cnic);
  if (input.phone) form.append("phone", input.phone);
  if (input.resume) form.append("resume", input.resume);
  const { data } = await apiClient.post("/auth/register", form, { headers: { "Content-Type": "multipart/form-data" } });
  return data;
}

export async function updateMyProfile(changes: Partial<{ full_name: string; cnic: string; phone: string; headline: string; location: string; links: Record<string, string>; skills: string[] }>) {
  const { data } = await apiClient.patch("/auth/me/profile", changes);
  return data;
}

export async function replaceMyResume(file: File): Promise<{ resume_filename: string; characters: number }> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.post("/auth/me/resume", form, { headers: { "Content-Type": "multipart/form-data" } });
  return data;
}

export async function myResumeUrl(): Promise<string> {
  const { data } = await apiClient.get<{ url: string }>("/auth/me/resume-url");
  return data.url;
}

// ─── Jobs ───────────────────────────────────────────────────────────

export async function listJobs(params: { status?: JobStatus; q?: string; department?: string } = {}): Promise<Job[]> {
  const { data } = await apiClient.get<Job[]>("/jobs", { params });
  return data;
}

export async function recommendedJobs(limit = 6): Promise<RecommendedJob[]> {
  const { data } = await apiClient.get<RecommendedJob[]>("/jobs/recommended", { params: { limit } });
  return data;
}

export async function getJob(id: string): Promise<Job> {
  const { data } = await apiClient.get<Job>(`/jobs/${id}`);
  return data;
}

export async function createJob(input: Partial<JobInput> & { title: string; publish?: boolean }): Promise<Job> {
  const { data } = await apiClient.post<Job>("/jobs", input);
  return data;
}

export async function updateJob(id: string, changes: Partial<JobInput>): Promise<Job> {
  const { data } = await apiClient.patch<Job>(`/jobs/${id}`, changes);
  return data;
}

export async function publishJob(id: string): Promise<Job> {
  const { data } = await apiClient.post<Job>(`/jobs/${id}/publish`);
  return data;
}

export async function closeJob(id: string): Promise<Job> {
  const { data } = await apiClient.post<Job>(`/jobs/${id}/close`);
  return data;
}

export async function deleteJob(id: string): Promise<void> {
  await apiClient.delete(`/jobs/${id}`);
}

export async function analyzeDraft(input: { title: string; description: string; requirements: string[]; skills: string[]; min_years?: number | null; degree?: string | null }): Promise<DraftAnalysis> {
  const { data } = await apiClient.post<DraftAnalysis>("/jobs/analyze-draft", input);
  return data;
}

// ─── Applications ───────────────────────────────────────────────────

export async function applyToJob(jobId: string, answers: Record<string, string>, resume?: File | null) {
  const form = new FormData();
  form.append("job_id", jobId);
  form.append("answers", JSON.stringify(answers));
  if (resume) form.append("resume", resume);
  const { data } = await apiClient.post("/applications", form, { headers: { "Content-Type": "multipart/form-data" } });
  return data as { id: string };
}

export async function myApplications(): Promise<MyApplication[]> {
  const { data } = await apiClient.get<MyApplication[]>("/applications/mine");
  return data;
}

export async function withdrawApplication(id: string) {
  const { data } = await apiClient.post(`/applications/${id}/withdraw`);
  return data;
}

export async function listApplications(params: { job_id?: string; stage?: string; q?: string; page?: number; page_size?: number }): Promise<Paged<RankedApplication>> {
  const { data } = await apiClient.get<Paged<RankedApplication>>("/applications", { params });
  return data;
}

export async function getApplication(id: string): Promise<ApplicationDetail> {
  const { data } = await apiClient.get<ApplicationDetail>(`/applications/${id}`);
  return data;
}

export async function applicationResumeUrl(id: string): Promise<{ url: string; filename: string }> {
  const { data } = await apiClient.get(`/applications/${id}/resume-url`);
  return data;
}

export async function setApplicationStatus(id: string, status: ApplicationStatus, reason?: string) {
  const { data } = await apiClient.patch(`/applications/${id}/status`, { status, reason });
  return data;
}

export async function rescoreApplication(id: string) {
  await apiClient.post(`/applications/${id}/rescore`);
}

export async function overrideScore(id: string, override_score: number, reason?: string) {
  const { data } = await apiClient.post(`/applications/${id}/override`, { override_score, reason });
  return data;
}

export async function createOfferForApplication(id: string, input: { salary: number; joining_date: string; expiry_date: string; designation?: string; department?: string }) {
  const { data } = await apiClient.post(`/applications/${id}/create-offer`, input);
  return data;
}

/** Download the ranked list as CSV (authenticated request → browser download). */
export async function downloadRankedCsv(params: { job_id?: string; stage?: string; q?: string }) {
  const { data } = await apiClient.get("/applications/export.csv", { params, responseType: "blob" });
  const url = URL.createObjectURL(data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "candidates_report.csv";
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Interviews ─────────────────────────────────────────────────────

export async function listInterviews(params: { status?: RoundStatus; upcoming?: boolean; application_id?: string } = {}): Promise<InterviewRound[]> {
  const { data } = await apiClient.get<InterviewRound[]>("/interviews", { params });
  return data;
}

export async function getInterview(id: string): Promise<InterviewRound> {
  const { data } = await apiClient.get<InterviewRound>(`/interviews/${id}`);
  return data;
}

export async function scheduleInterview(input: {
  application_id: string; round_type: RoundType; scheduled_at: string; duration_minutes?: number;
  interviewer_name?: string; meeting_link?: string; notes?: string;
}): Promise<InterviewRound> {
  const { data } = await apiClient.post<InterviewRound>("/interviews", input);
  return data;
}

export async function updateInterview(id: string, changes: Partial<{ scheduled_at: string; duration_minutes: number; interviewer_name: string; meeting_link: string; notes: string; status: RoundStatus }>) {
  const { data } = await apiClient.patch(`/interviews/${id}`, changes);
  return data;
}

export async function analyzeTranscript(id: string, transcript: string): Promise<EvaluationResult> {
  const { data } = await apiClient.post<EvaluationResult>(`/interviews/${id}/analyze`, { transcript });
  return data;
}

export async function scoreRoundManually(id: string, score: number, notes?: string): Promise<EvaluationResult> {
  const { data } = await apiClient.post<EvaluationResult>(`/interviews/${id}/score`, { score, notes });
  return data;
}

// ─── Screening ──────────────────────────────────────────────────────

export async function extractResumeText(file: File): Promise<{ text: string; filename: string }> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.post("/screening/extract-text", form, { headers: { "Content-Type": "multipart/form-data" } });
  return data;
}

export async function refreshEngine(jobId?: string): Promise<{ count: number }> {
  const { data } = await apiClient.post("/screening/rescore", null, { params: { job_id: jobId } });
  return data;
}

export interface BatchResult {
  id: string;
  filename: string;
  final_score: number;
  explanation: string;
  knockout: { failed: boolean; reason: string | null };
  breakdown: ScoreBreakdown;
  candidate_profile: ParsedResume;
}

export type BatchMessage =
  | { type: "progress"; progress: number; message: string }
  | { type: "result_update"; result: BatchResult }
  | { type: "result_error"; id: string; filename: string; message: string }
  | { type: "complete"; progress: number; message: string; results: BatchResult[]; job_description: { skills: string[]; years: number; education: string } }
  | { type: "error"; message: string };

/** Open the bulk-screening WebSocket and stream messages to `onMessage`. */
export async function runBatchScreening(
  jdText: string,
  resumes: { id: string; filename: string; text: string }[],
  onMessage: (msg: BatchMessage) => void,
  jobId?: string,
): Promise<WebSocket> {
  const token = await getAccessToken();
  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/^http/, "ws");
  const ws = new WebSocket(`${base}/screening/ws/batch`);
  ws.onopen = () => ws.send(JSON.stringify({ token, jd_text: jdText, job_id: jobId, resumes }));
  ws.onmessage = (event) => onMessage(JSON.parse(event.data) as BatchMessage);
  ws.onerror = () => onMessage({ type: "error", message: "Connection to the screening engine failed." });
  return ws;
}

// ─── Career coach ───────────────────────────────────────────────────

export interface RewriteResult {
  bullets: { original: string; improved: string; rationale: string }[];
  summary_tip: string;
}

export interface SkillGapResult {
  target_title: string;
  match_percentage: number;
  matched_skills: string[];
  missing_skills: string[];
  overview: string;
  gaps: { skill: string; importance: string; why_it_matters: string; how_to_learn: string; estimated_weeks: number }[];
  strengths_to_highlight: string[];
}

export async function careerRewrite(target_title: string): Promise<RewriteResult> {
  const { data } = await apiClient.post<RewriteResult>("/career/rewrite", { target_title });
  return data;
}

export async function careerSkillGaps(input: { job_id?: string; target_title?: string; required_skills?: string[] }): Promise<SkillGapResult> {
  const { data } = await apiClient.post<SkillGapResult>("/career/skill-gaps", input);
  return data;
}

export async function careerChat(message: string, history: { role: "user" | "assistant"; content: string }[]): Promise<string> {
  const { data } = await apiClient.post<{ reply: string }>("/career/chat", { message, history });
  return data.reply;
}

// ─── Admin & dashboard ──────────────────────────────────────────────

export async function getSettings(): Promise<SystemSettings> {
  const { data } = await apiClient.get<SystemSettings>("/admin/settings");
  return data;
}

export async function saveSettings(changes: Partial<SystemSettings>): Promise<SystemSettings> {
  const { data } = await apiClient.put<SystemSettings>("/admin/settings", changes);
  return data;
}

export async function getEngineStatus(): Promise<EngineStatus> {
  const { data } = await apiClient.get<EngineStatus>("/admin/engine-status");
  return data;
}

export async function getLogs(params: { category?: string; limit?: number } = {}): Promise<ActivityEntry[]> {
  const { data } = await apiClient.get<ActivityEntry[]>("/admin/logs", { params });
  return data;
}

export async function retrainModel(): Promise<{ status: string; message: string; weights: SystemSettings["weights"] | null; mse: number | null; samples: number; model_version?: string }> {
  const { data } = await apiClient.post("/admin/retrain");
  return data;
}

export async function warmupEngine() {
  await apiClient.post("/admin/warmup");
}

export async function getAtsDashboard(): Promise<AtsDashboard> {
  const { data } = await apiClient.get<AtsDashboard>("/ats/dashboard");
  return data;
}

// ─── Offers (candidate side) ────────────────────────────────────────

export async function myOffers(): Promise<import("./endpoints").Offer[]> {
  const { data } = await apiClient.get("/post-hiring/offers/mine/list");
  return data;
}

export async function respondToOffer(offerId: string, status: "Accepted" | "Rejected") {
  const { data } = await apiClient.patch(`/post-hiring/offers/${offerId}/status`, { status });
  return data;
}

// ─── Notifications ──────────────────────────────────────────────────

export interface AppNotification {
  id: string;
  notification_type: string;
  title: string;
  message: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  is_read: boolean;
  created_at: string;
}

export async function listNotifications(unreadOnly = false): Promise<{ items: AppNotification[]; unread: number }> {
  const { data } = await apiClient.get("/notifications", { params: { unread_only: unreadOnly } });
  return data;
}

export async function markNotificationRead(id: string) {
  await apiClient.post(`/notifications/${id}/read`);
}

export async function markAllNotificationsRead() {
  await apiClient.post("/notifications/read-all");
}

// ─── Performance reviews ────────────────────────────────────────────

export type ReviewType = "Probation" | "Quarterly" | "Annual" | "Ad Hoc";
export type ReviewStatus = "Draft" | "Pending" | "Submitted" | "Acknowledged";

export interface PerformanceReview {
  id: string;
  employee_id: string;
  reviewer_id: string;
  review_period_start: string;
  review_period_end: string;
  review_type: ReviewType;
  overall_rating: number | null;
  manager_feedback: string | null;
  employee_feedback: string | null;
  goals: string | null;
  achievements: string | null;
  areas_for_improvement: string | null;
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
}

export type ReviewInput = Pick<PerformanceReview, "employee_id" | "review_period_start" | "review_period_end" | "review_type"> &
  Partial<Pick<PerformanceReview, "overall_rating" | "manager_feedback" | "goals" | "achievements" | "areas_for_improvement">>;

export async function listReviews(employeeId?: string): Promise<PerformanceReview[]> {
  const { data } = await apiClient.get("/performance-reviews", { params: { employee_id: employeeId } });
  return data;
}

export async function createReview(input: ReviewInput): Promise<PerformanceReview> {
  const { data } = await apiClient.post("/performance-reviews", input);
  return data;
}

export async function updateReview(id: string, changes: Partial<ReviewInput>): Promise<PerformanceReview> {
  const { data } = await apiClient.patch(`/performance-reviews/${id}`, changes);
  return data;
}

export async function submitReview(id: string): Promise<PerformanceReview> {
  const { data } = await apiClient.post(`/performance-reviews/${id}/submit`);
  return data;
}

export async function addReviewFeedback(id: string, employee_feedback: string): Promise<PerformanceReview> {
  const { data } = await apiClient.patch(`/performance-reviews/${id}/employee-feedback`, { employee_feedback });
  return data;
}

export async function acknowledgeReview(id: string): Promise<PerformanceReview> {
  const { data } = await apiClient.post(`/performance-reviews/${id}/acknowledge`);
  return data;
}

// ─── Downloads ──────────────────────────────────────────────────────

/** Fetch an authenticated file and hand it to the browser. */
export async function downloadFile(path: string, filename: string, params?: Record<string, string | undefined>) {
  const { data } = await apiClient.get(path, { params, responseType: "blob" });
  const url = URL.createObjectURL(data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Change history / undo ──────────────────────────────────────────

export interface ChangeEntry {
  id: string;
  label: string;
  actor_name: string | null;
  undone_at: string | null;
  undone_by: string | null;
  created_at: string;
}

export async function listChanges(): Promise<ChangeEntry[]> {
  const { data } = await apiClient.get("/changes");
  return data;
}

export async function undoChange(id: string, force = false) {
  const { data } = await apiClient.post(`/changes/${id}/undo`, null, { params: { force } });
  return data as { id: string; label: string };
}

// ─── Employees ──────────────────────────────────────────────────────

export interface AutofillSuggestion {
  field: string;
  label: string;
  current: string | null;
  suggested: string;
}

export async function updateEmployee(id: string, changes: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/post-hiring/employees/${id}`, changes);
  return data;
}

export async function autofillEmployee(id: string): Promise<{ suggestions: AutofillSuggestion[]; sources: string[] }> {
  const { data } = await apiClient.post(`/post-hiring/employees/${id}/autofill`);
  return data;
}

// ─── Attendance (HR) ────────────────────────────────────────────────

export type AttendanceStatusValue = "Present" | "Late" | "Absent" | "Leave";

export interface GridEmployee {
  id: string;
  employee_id: string;
  name: string;
  department: string;
  designation: string;
  joining_date: string;
  status: string;
}

export interface GridRecord {
  id: string;
  employee_id: string;
  date: string;
  status: AttendanceStatusValue;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
}

export interface AttendanceMarkInput {
  employee_id: string;
  date: string;
  status: AttendanceStatusValue | null;
  check_in?: string | null;
  check_out?: string | null;
  notes?: string | null;
}

export async function getAttendanceGrid(start_date: string, end_date: string): Promise<{ employees: GridEmployee[]; records: GridRecord[] }> {
  const { data } = await apiClient.get("/post-hiring/attendance/grid", { params: { start_date, end_date } });
  return data;
}

export async function markAttendance(records: AttendanceMarkInput[], label?: string) {
  const { data } = await apiClient.put("/post-hiring/attendance/mark", { records, label });
  return data as { saved: number; cleared: number };
}

export async function importAttendance(file: File): Promise<{ imported: number; errors: { line: number; error: string }[] }> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.post("/post-hiring/attendance/import", form, { headers: { "Content-Type": "multipart/form-data" } });
  return data;
}

// ─── Email centre ───────────────────────────────────────────────────

export interface EmailTemplate {
  key: string;
  name: string;
  description: string;
  subject: string;
  body: string;
  delivery_mode: "auto" | "draft" | "off";
  use_ai: boolean;
}

export interface OutboxEmail {
  id: string;
  template_key: string | null;
  recipient_email: string;
  recipient_name: string | null;
  subject: string;
  body: string;
  status: "Draft" | "Sent" | "Undelivered" | "Failed" | "Discarded";
  ai_generated: boolean;
  error: string | null;
  sent_at: string | null;
  created_at: string;
}

export async function emailStatus(): Promise<{ smtp_configured: boolean; ai_configured: boolean }> {
  const { data } = await apiClient.get("/emails/status");
  return data;
}

export async function listEmailTemplates(): Promise<EmailTemplate[]> {
  const { data } = await apiClient.get("/emails/templates");
  return data;
}

export async function updateEmailTemplate(key: string, changes: Partial<EmailTemplate>) {
  const { data } = await apiClient.patch(`/emails/templates/${key}`, changes);
  return data as EmailTemplate;
}

export async function listOutbox(status: string): Promise<OutboxEmail[]> {
  const { data } = await apiClient.get("/emails/outbox", { params: { status } });
  return data;
}

export async function createEmailDraft(input: { recipient_email: string; recipient_name?: string; subject: string; body: string }) {
  const { data } = await apiClient.post("/emails/outbox", input);
  return data as OutboxEmail;
}

export async function updateEmailDraft(id: string, changes: Partial<Pick<OutboxEmail, "recipient_email" | "subject" | "body">>) {
  const { data } = await apiClient.patch(`/emails/outbox/${id}`, changes);
  return data as OutboxEmail;
}

export async function sendEmailDraft(id: string) {
  const { data } = await apiClient.post(`/emails/outbox/${id}/send`);
  return data as OutboxEmail;
}

export async function discardEmailDraft(id: string) {
  await apiClient.post(`/emails/outbox/${id}/discard`);
}

export async function aiDraftEmail(employee_id: string, purpose: string) {
  const { data } = await apiClient.post("/emails/ai-draft", { employee_id, purpose });
  return data as OutboxEmail;
}

// ─── Payroll ────────────────────────────────────────────────────────

export interface PayrollRun {
  id: string;
  period: string;
  status: "Draft" | "Submitted" | "Approved";
  working_days: number;
  ai_summary: string | null;
  prepared_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
}

export interface PayrollItem {
  id: string;
  employee_code: string;
  employee_name: string;
  department: string | null;
  designation: string | null;
  bank_account: string | null;
  basic_salary: number;
  allowances: number;
  payable_days: number;
  present_days: number;
  late_days: number;
  leave_days: number;
  absent_days: number;
  unmarked_days: number;
  deductions: number;
  adjustment: number;
  net_pay: number;
  notes: string | null;
  flags: string[];
}

export interface PayrollDetail {
  run: PayrollRun;
  items: PayrollItem[];
  totals: { headcount: number; gross: number; deductions: number; adjustments: number; net: number };
}

export async function getPayroll(month: string): Promise<PayrollDetail> {
  const { data } = await apiClient.get(`/payroll/${month}`);
  return data;
}

export async function generatePayroll(month: string): Promise<PayrollDetail> {
  const { data } = await apiClient.post("/payroll/generate", null, { params: { month } });
  return data;
}

export async function updatePayrollItem(id: string, changes: { adjustment?: number; notes?: string }) {
  const { data } = await apiClient.patch(`/payroll/items/${id}`, changes);
  return data as PayrollItem;
}

export async function setPayrollStatus(month: string, status: PayrollRun["status"], approved_by?: string) {
  await apiClient.post(`/payroll/${month}/status`, { status, approved_by });
}

export async function payrollAiSummary(month: string) {
  await apiClient.post(`/payroll/${month}/ai-summary`);
}
