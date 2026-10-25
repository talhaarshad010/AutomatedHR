"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  FileText,
  ShieldCheck,
  KanbanSquare,
  Users,
  Clock,
  CalendarDays,
  UserCheck,
  BarChart3,
  Bell,
  Star,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  UserPlus,
} from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
}

const navItems: NavItem[] = [
  { label: "Dashboard", href: "/post-hiring", icon: LayoutDashboard },
  { label: "Candidates", href: "/post-hiring/candidates", icon: UserPlus },
  { label: "Offers", href: "/post-hiring/offers", icon: FileText },
  { label: "Documents", href: "/post-hiring/documents", icon: ShieldCheck },
  { label: "Onboarding", href: "/post-hiring/onboarding", icon: KanbanSquare },
  { label: "Employees", href: "/post-hiring/employees", icon: Users },
  { label: "Attendance", href: "/post-hiring/attendance", icon: Clock },
  { label: "Leave", href: "/post-hiring/leaves", icon: CalendarDays },
  { label: "Probation", href: "/post-hiring/probation", icon: UserCheck },
  { label: "Performance", href: "/post-hiring/performance", icon: Star },
  { label: "Analytics", href: "/post-hiring/analytics", icon: BarChart3 },
  { label: "Notifications", href: "/post-hiring/notifications", icon: Bell },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 h-screen flex flex-col border-r bg-white transition-all duration-300",
        collapsed ? "w-[72px]" : "w-[260px]"
      )}
    >
      {/* Logo */}
      <div className="flex h-16 items-center gap-3 border-b px-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-recruito-purple to-recruito-blue shadow-sm shrink-0">
          <Briefcase className="h-5 w-5 text-white" />
        </div>
        {!collapsed && (
          <div className="flex flex-col overflow-hidden">
            <span className="text-base font-bold tracking-tight text-foreground">
              Recruito
            </span>
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">
              Post-Hiring
            </span>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/post-hiring" &&
              pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                isActive
                  ? "bg-gradient-to-r from-purple-50 to-blue-50 text-recruito-purple shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
                collapsed && "justify-center px-0"
              )}
            >
              <item.icon
                className={cn(
                  "h-5 w-5 shrink-0 transition-colors",
                  isActive ? "text-recruito-purple" : ""
                )}
              />
              {!collapsed && <span>{item.label}</span>}
              {isActive && !collapsed && (
                <div className="ml-auto h-1.5 w-1.5 rounded-full bg-recruito-purple" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Collapse toggle */}
      <div className="border-t p-3">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex w-full items-center justify-center rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <ChevronRight className="h-5 w-5" />
          ) : (
            <ChevronLeft className="h-5 w-5" />
          )}
        </button>
      </div>
    </aside>
  );
}
