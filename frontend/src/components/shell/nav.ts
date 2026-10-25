import type { Role } from "@/lib/auth";

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  /** Match nested routes too (default true). */
  prefix?: boolean;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

const HR_NAV: NavSection[] = [
  {
    items: [
      { label: "Dashboard", href: "/hr", icon: "dashboard", prefix: false },
      { label: "Candidates", href: "/hr/candidates", icon: "group" },
      { label: "Jobs", href: "/hr/jobs", icon: "work" },
      { label: "Interviews", href: "/hr/interviews", icon: "calendar_today" },
      { label: "Bulk Screening", href: "/hr/screening", icon: "upload_file" },
      { label: "Analytics", href: "/hr/analytics", icon: "analytics" },
    ],
  },
  {
    title: "Post-Hiring",
    items: [
      { label: "Overview", href: "/post-hiring", icon: "space_dashboard", prefix: false },
      { label: "Offers", href: "/post-hiring/offers", icon: "contract" },
      { label: "Documents", href: "/post-hiring/documents", icon: "verified_user" },
      { label: "Onboarding", href: "/post-hiring/onboarding", icon: "checklist" },
      { label: "Employees", href: "/post-hiring/employees", icon: "badge" },
      { label: "Probation", href: "/post-hiring/probation", icon: "hourglass_top" },
      { label: "Attendance", href: "/post-hiring/attendance", icon: "schedule" },
      { label: "Leaves", href: "/post-hiring/leaves", icon: "beach_access" },
      { label: "Performance", href: "/post-hiring/performance", icon: "trending_up" },
      { label: "Notifications", href: "/post-hiring/notifications", icon: "notifications" },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { label: "Model Settings", href: "/admin/settings", icon: "psychology" },
      { label: "Architecture", href: "/admin/architecture", icon: "account_tree" },
    ],
  },
];

const CANDIDATE_NAV: NavSection[] = [
  {
    items: [
      { label: "Dashboard", href: "/candidate", icon: "dashboard", prefix: false },
      { label: "Jobs", href: "/candidate/jobs", icon: "work" },
      { label: "My Applications", href: "/candidate/applications", icon: "assignment" },
      { label: "Career Coach", href: "/candidate/career", icon: "auto_awesome" },
      { label: "Onboarding", href: "/candidate/onboarding", icon: "rocket_launch" },
      { label: "Notifications", href: "/candidate/notifications", icon: "notifications" },
      { label: "Profile", href: "/candidate/profile", icon: "person" },
    ],
  },
];

const EMPLOYEE_NAV: NavSection[] = [
  {
    items: [
      { label: "Home", href: "/employee", icon: "home", prefix: false },
      { label: "Attendance", href: "/employee/attendance", icon: "schedule" },
      { label: "Leaves", href: "/employee/leaves", icon: "beach_access" },
      { label: "Performance", href: "/employee/performance", icon: "trending_up" },
      { label: "Notifications", href: "/employee/notifications", icon: "notifications" },
    ],
  },
];

export function navForRole(role: Role): NavSection[] {
  if (role === "candidate") return CANDIDATE_NAV;
  if (role === "employee") return EMPLOYEE_NAV;
  return HR_NAV;
}
