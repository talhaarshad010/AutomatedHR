import { Badge } from "@/components/ui/badge";

type StatusType =
  | "Draft"
  | "Sent"
  | "Accepted"
  | "Rejected"
  | "Pending"
  | "Verified"
  | "In Progress"
  | "Completed"
  | "Active"
  | "Probation"
  | "Terminated"
  | "Confirmed"
  | "Extended"
  | "Approved"
  | "Present"
  | "Absent"
  | "Late"
  | "Leave"
  | "Failed"
  | string;

const statusVariantMap: Record<string, "success" | "warning" | "info" | "destructive" | "purple" | "secondary" | "default" | "ai"> = {
  // ATS pipeline
  Applied: "default",
  Screening: "info",
  HR_Round: "info",
  Technical_Round: "info",
  CEO_Round: "purple",
  Finalist: "ai",
  Offered: "ai",
  Hired: "success",
  Withdrawn: "secondary",
  Published: "success",
  Closed: "secondary",
  Scheduled: "info",
  Cancelled: "secondary",
  Processing: "info",

  // Offer
  Draft: "secondary",
  Sent: "info",
  Accepted: "success",
  Rejected: "destructive",

  // Document / General
  Pending: "warning",
  Verified: "success",

  // Onboarding
  "In Progress": "info",
  Completed: "success",

  // Employee
  Active: "success",
  Probation: "purple",
  Terminated: "destructive",
  Confirmed: "success",
  Extended: "warning",

  // Leave
  Approved: "success",

  // Attendance
  Present: "success",
  Absent: "destructive",
  Late: "warning",
  Leave: "info",

  // Email
  Failed: "destructive",
};

const statusLabelMap: Record<string, string> = {
  HR_Round: "HR Round",
  Technical_Round: "Technical",
  CEO_Round: "CEO Round",
  Offered: "Offer Sent",
};

export function StatusBadge({ status, label }: { status: StatusType; label?: string }) {
  const variant = statusVariantMap[status] || "secondary";

  return <Badge variant={variant}>{label ?? statusLabelMap[status] ?? status}</Badge>;
}
