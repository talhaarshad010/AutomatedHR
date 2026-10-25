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

const statusVariantMap: Record<string, "success" | "warning" | "info" | "destructive" | "purple" | "secondary" | "default"> = {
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

export function StatusBadge({ status }: { status: StatusType }) {
  const variant = statusVariantMap[status] || "secondary";

  return <Badge variant={variant}>{status}</Badge>;
}
