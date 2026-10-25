import apiClient from "./client";

// ─── Types ──────────────────────────────────────────────────────────

export interface DashboardKPIs {
  total_employees: number;
  pending_offers: number;
  onboarding_candidates: number;
  pending_leave_requests: number;
}

export interface HiringFunnelData {
  total_applicants: number;
  shortlisted: number;
  interviewed: number;
  offers_sent: number;
  offers_accepted: number;
  hired: number;
}

export interface AttendanceTrendPoint {
  date: string;
  present: number;
  absent: number;
  late: number;
  on_leave: number;
}

export interface Offer {
  id: string;
  candidate_id: string;
  candidate_name?: string;
  candidate_email?: string;
  salary: number;
  joining_date: string;
  expiry_date: string;
  designation: string;
  department: string;
  status: "Draft" | "Sent" | "Accepted" | "Rejected";
  email_delivery_status: "Pending" | "Sent" | "Failed";
  storage_path?: string;
  created_at: string;
  updated_at: string;
}

export interface OfferCreate {
  candidate_id: string;
  salary: number;
  joining_date: string;
  expiry_date: string;
  designation: string;
  department: string;
}

export interface DocumentVerification {
  id: string;
  candidate_id: string;
  candidate_name?: string;
  document_type: "CNIC" | "Resume" | "Degree" | "Other";
  file_url: string;
  verification_status: "Pending" | "Verified" | "Rejected";
  hr_remarks?: string;
  created_at: string;
  updated_at: string;
}

export interface OnboardingTask {
  id: string;
  candidate_id: string;
  candidate_name?: string;
  task_name: string;
  category: "HR" | "IT" | "Manager" | "Employee";
  assigned_user_id?: string;
  due_date: string;
  status: "Pending" | "In Progress" | "Completed";
  completion_date?: string;
  created_at: string;
}

export interface Employee {
  id: string;
  candidate_id: string;
  employee_id: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  department: string;
  designation: string;
  joining_date: string;
  employment_type: "Full-Time" | "Part-Time" | "Contract";
  status: "Active" | "Probation" | "Terminated";
  created_at: string;
}

export interface EmployeeProfile {
  employee: Employee;
  candidate: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone?: string;
  };
  probation?: {
    id: string;
    start_date: string;
    end_date: string;
    final_status: string;
    manager_feedback?: string;
    hr_feedback?: string;
  };
  leave_balances: Array<{
    leave_type: string;
    total_allocated: number;
    used: number;
    remaining: number;
  }>;
  recent_attendance: Array<{
    date: string;
    check_in_time?: string;
    check_out_time?: string;
    status: string;
  }>;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  employee_name?: string;
  start_date: string;
  end_date: string;
  leave_type: "Sick" | "Casual" | "Annual";
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
  created_at: string;
}

// ─── Dashboard ──────────────────────────────────────────────────────

export async function fetchDashboardKPIs(): Promise<DashboardKPIs> {
  const { data } = await apiClient.get("/post-hiring/dashboard-kpis");
  return data;
}

// ─── Analytics ──────────────────────────────────────────────────────

export async function fetchHiringFunnel(): Promise<HiringFunnelData> {
  const { data } = await apiClient.get("/post-hiring/analytics/hiring-funnel");
  return data;
}

export async function fetchAttendanceTrends(): Promise<AttendanceTrendPoint[]> {
  // The API wraps the series: { data: AttendanceTrendPoint[] }
  const { data } = await apiClient.get<{ data: AttendanceTrendPoint[] }>("/post-hiring/analytics/attendance-trends");
  return Array.isArray(data?.data) ? data.data : [];
}

// ─── Offers ─────────────────────────────────────────────────────────

export async function fetchOffers(status?: string): Promise<Offer[]> {
  const params = status ? { status } : {};
  const { data } = await apiClient.get("/post-hiring/offers", { params });
  return data;
}

export async function createOffer(offer: OfferCreate): Promise<Offer> {
  const { data } = await apiClient.post("/post-hiring/offers", offer);
  return data;
}

export async function resendOfferEmail(offerId: string): Promise<void> {
  await apiClient.post(`/post-hiring/offers/${offerId}/resend-email`);
}

export async function getOfferPdfUrl(offerId: string): Promise<string> {
  const { data } = await apiClient.get(`/post-hiring/offers/${offerId}/pdf`);
  return data.url;
}

export async function updateOfferStatus(
  offerId: string,
  status: string
): Promise<Offer> {
  const { data } = await apiClient.patch(`/post-hiring/offers/${offerId}/status`, {
    status,
  });
  return data;
}

// ─── Documents ──────────────────────────────────────────────────────

export async function fetchDocuments(
  candidateId?: string
): Promise<DocumentVerification[]> {
  const params = candidateId ? { candidate_id: candidateId } : {};
  const { data } = await apiClient.get("/post-hiring/documents", { params });
  return data;
}

export async function updateDocument(
  documentId: string,
  update: { verification_status: string; hr_remarks?: string }
): Promise<DocumentVerification> {
  const { data } = await apiClient.patch(`/post-hiring/documents/${documentId}`, update);
  return data;
}

// ─── Pre-Boarding (Candidate Self-Service) ───────────────────────────

export async function fetchPreBoardingStatus(
  candidateId: string
): Promise<{
  candidate_id: string;
  offer: Offer | null;
  offer_pdf_url: string | null;
  documents: DocumentVerification[];
}> {
  const { data } = await apiClient.get(`/post-hiring/pre-boarding/${candidateId}`);
  return data;
}

export async function uploadPreBoardingDocument(
  candidateId: string,
  documentType: "CNIC" | "Resume" | "Degree" | "Other",
  file: File
): Promise<DocumentVerification> {
  const formData = new FormData();
  formData.append("file", file);
  
  // Note: we pass document_type via query params since the FastAPI endpoint expects it that way
  const { data } = await apiClient.post(
    `/post-hiring/pre-boarding/${candidateId}/upload`,
    formData,
    {
      params: { document_type: documentType },
      headers: {
        "Content-Type": "multipart/form-data",
      },
    }
  );
  return data;
}

// ─── Onboarding ─────────────────────────────────────────────────────

export async function fetchOnboardingTasks(filters?: {
  status?: string;
  assigned_user_id?: string;
}): Promise<OnboardingTask[]> {
  const { data } = await apiClient.get("/post-hiring/onboarding-tasks", {
    params: filters,
  });
  return data;
}

export async function updateOnboardingTask(
  taskId: string,
  update: { status: string }
): Promise<OnboardingTask & { all_completed: boolean }> {
  const { data } = await apiClient.patch(`/post-hiring/onboarding-tasks/${taskId}`, update);
  return data;
}

// ─── Directory ──────────────────────────────────────────────────────

export async function fetchDirectory(params?: {
  search?: string;
  department?: string;
  limit?: number;
  offset?: number;
}): Promise<{ employees: Employee[]; total: number }> {
  const { data } = await apiClient.get("/post-hiring/directory", { params });
  return data;
}

// ─── Profile ────────────────────────────────────────────────────────

export async function fetchEmployeeProfile(
  employeeId: string
): Promise<EmployeeProfile> {
  const { data } = await apiClient.get(`/post-hiring/profile/${employeeId}`);
  return data;
}

// ─── Attendance ─────────────────────────────────────────────────────

export async function checkIn(employeeId: string): Promise<{ status: string }> {
  const { data } = await apiClient.post("/post-hiring/attendance/check-in", null, {
    params: { employee_id: employeeId }
  });
  return data;
}

export async function checkOut(employeeId: string): Promise<{ status: string }> {
  const { data } = await apiClient.post("/post-hiring/attendance/check-out", null, {
    params: { employee_id: employeeId }
  });
  return data;
}

export async function fetchAttendance(params?: {
  employee_id?: string;
  start_date?: string;
  end_date?: string;
}): Promise<Array<{ date: string; check_in_time?: string; check_out_time?: string; status: string }>> {
  const { data } = await apiClient.get("/post-hiring/attendance", { params });
  return data;
}

// ─── Leave ──────────────────────────────────────────────────────────

export async function fetchLeaves(params?: {
  employee_id?: string;
  status?: string;
}): Promise<LeaveRequest[]> {
  const { data } = await apiClient.get("/post-hiring/leaves", { params });
  return data;
}

export async function createLeaveRequest(employeeId: string, request: {
  start_date: string;
  end_date: string;
  leave_type: string;
  reason: string;
}): Promise<LeaveRequest> {
  const { data } = await apiClient.post("/post-hiring/leaves", request, { params: { employee_id: employeeId } });
  return data;
}

export async function approveLeave(
  leaveId: string,
  action: "Approved" | "Rejected"
): Promise<LeaveRequest> {
  const { data } = await apiClient.post(`/post-hiring/leaves/${leaveId}/approve`, {
    status: action,
  });
  return data;
}

// ─── Probation ──────────────────────────────────────────────────────

export async function fetchProbations(params?: {
  employee_id?: string;
}): Promise<Array<{
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  final_status: string;
  manager_feedback?: string;
  hr_feedback?: string;
}>> {
  const { data } = await apiClient.get("/post-hiring/probation", { params });
  return data;
}

export async function reviewProbation(
  probationId: string,
  update: {
    manager_feedback?: string;
    hr_feedback?: string;
    final_status?: string;
  }
): Promise<void> {
  await apiClient.patch(`/post-hiring/probation/${probationId}/review`, update);
}
