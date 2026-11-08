"use client";

import React, { useEffect, useState } from "react";
import {
  Users,
  FileText,
  KanbanSquare,
  CalendarDays,
  TrendingUp,
  ArrowRight,
  Plus,
  ShieldCheck,
  UserCheck,
  ClipboardList,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { KPICard } from "@/components/ui/kpi-card";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  fetchDashboardKPIs,
  fetchHiringFunnel,
  fetchAttendanceTrends,
  type DashboardKPIs,
  type HiringFunnelData,
  type AttendanceTrendPoint,
} from "@/lib/api/endpoints";
import { fetchDirectory } from "@/lib/api/endpoints";
import { getLogs } from "@/lib/api/ats";
import { timeAgo } from "@/lib/format";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";

// ── Mock data for demo (replaced by API when backend is running) ────
const DEMO_KPIS: DashboardKPIs = {
  total_employees: 0,
  pending_offers: 0,
  onboarding_candidates: 0,
  pending_leave_requests: 0,
};

const DEMO_FUNNEL: HiringFunnelData = {
  total_applicants: 0,
  shortlisted: 0,
  interviewed: 0,
  offers_sent: 0,
  offers_accepted: 0,
  hired: 0,
};

const DEMO_TRENDS: AttendanceTrendPoint[] = [];

// ── Quick actions ───────────────────────────────────────────────────
const quickActions = [
  {
    label: "Generate Offer",
    icon: Plus,
    href: "/post-hiring/offers",
    color: "from-purple-500 to-purple-700",
  },
  {
    label: "Verify Documents",
    icon: ShieldCheck,
    href: "/post-hiring/documents",
    color: "from-teal-500 to-teal-700",
  },
  {
    label: "View Employees",
    icon: Users,
    href: "/post-hiring/employees",
    color: "from-blue-500 to-blue-700",
  },
  {
    label: "Review Leaves",
    icon: CalendarDays,
    href: "/post-hiring/leaves",
    color: "from-orange-500 to-orange-600",
  },
];

// ── Pie chart colors ────────────────────────────────────────────────
const PIE_COLORS = ["#1e1b4b", "#4f46e5", "#0d9488", "#a5b4fc", "#94a3b8"];

export default function PostHiringDashboard() {
  const [kpis, setKpis] = useState<DashboardKPIs>(DEMO_KPIS);
  const [funnel, setFunnel] = useState<HiringFunnelData>(DEMO_FUNNEL);
  const [trends, setTrends] = useState<AttendanceTrendPoint[]>(DEMO_TRENDS);
  const [loading, setLoading] = useState(true);
  const [departmentData, setDepartmentData] = useState<{ name: string; value: number }[]>([]);
  const [recentActivity, setRecentActivity] = useState<{ action: string; name: string; time: string; status: string }[]>([]);

  useEffect(() => {
    fetchDirectory({ limit: 500 })
      .then(({ employees }) => {
        const counts: Record<string, number> = {};
        employees.forEach((e) => { counts[e.department] = (counts[e.department] || 0) + 1; });
        setDepartmentData(Object.entries(counts).map(([name, value]) => ({ name, value })));
      })
      .catch(() => setDepartmentData([]));
    getLogs({ limit: 5 })
      .then((logs) => setRecentActivity(logs.map((l) => ({ action: l.event, name: l.actor_name || "System", time: timeAgo(l.created_at), status: l.category === "pipeline" ? "Active" : "Pending" }))))
      .catch(() => setRecentActivity([]));
  }, []);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      try {
        const [kpiData, funnelData, trendData] = await Promise.allSettled([
          fetchDashboardKPIs(),
          fetchHiringFunnel(),
          fetchAttendanceTrends(),
        ]);

        if (kpiData.status === "fulfilled") setKpis(kpiData.value);
        if (funnelData.status === "fulfilled") setFunnel(funnelData.value);
        if (trendData.status === "fulfilled") setTrends(trendData.value);
      } catch {
        // API not available — keep demo data
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Transform funnel data for the bar chart
  const funnelChartData = [
    { stage: "Applicants", count: funnel.total_applicants, fill: "#1e1b4b" },
    { stage: "Shortlisted", count: funnel.shortlisted, fill: "#312e81" },
    { stage: "Interviewed", count: funnel.interviewed, fill: "#4f46e5" },
    { stage: "Offers Sent", count: funnel.offers_sent, fill: "#a5b4fc" },
    { stage: "Accepted", count: funnel.offers_accepted, fill: "#0d9488" },
    { stage: "Hired", count: funnel.hired, fill: "#5eead4" },
  ];

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader title="Post-Hiring Overview" description="Employees, offers, onboarding and leave at a glance." />
      {/* ── KPI Cards ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <KPICard
          title="Total Employees"
          value={kpis.total_employees}
          icon={Users}
          color="purple"
          loading={loading}
        />
        <KPICard
          title="Pending Offers"
          value={kpis.pending_offers}
          icon={FileText}
          color="blue"
          loading={loading}
        />
        <KPICard
          title="Active Onboarding"
          value={kpis.onboarding_candidates}
          icon={KanbanSquare}
          color="teal"
          loading={loading}
        />
        <KPICard
          title="Pending Leaves"
          value={kpis.pending_leave_requests}
          icon={CalendarDays}
          color="orange"
          loading={loading}
        />
      </div>

      {/* ── Charts Row ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Hiring Funnel */}
        <Card className="lg:col-span-2 border-0 shadow-sm">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-semibold">
                Hiring Funnel
              </CardTitle>
              <Link href="/post-hiring/analytics">
                <Button variant="ghost" size="sm" className="text-xs">
                  View Details
                  <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                {[...Array(4)].map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={funnelChartData}
                  layout="vertical"
                  margin={{ left: 20, right: 20, top: 5, bottom: 5 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="#f1f5f9"
                  />
                  <XAxis type="number" tick={{ fontSize: 12 }} stroke="#94a3b8" />
                  <YAxis
                    type="category"
                    dataKey="stage"
                    tick={{ fontSize: 12 }}
                    stroke="#94a3b8"
                    width={90}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "10px",
                      border: "none",
                      boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)",
                      fontFamily: "Inter",
                    }}
                  />
                  <Bar
                    dataKey="count"
                    radius={[0, 6, 6, 0]}
                    barSize={24}
                  >
                    {funnelChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Department Distribution */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">
              By Department
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-[200px] w-full rounded-xl" />
            ) : (
              <>
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={departmentData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={3}
                      dataKey="value"
                      stroke="none"
                    >
                      {departmentData.map((_, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={PIE_COLORS[index % PIE_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: "10px",
                        border: "none",
                        boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)",
                        fontFamily: "Inter",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {departmentData.map((dept, i) => (
                    <div key={dept.name} className="flex items-center gap-2 text-xs">
                      <div
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: PIE_COLORS[i % PIE_COLORS.length],
                        }}
                      />
                      <span className="text-muted-foreground truncate">
                        {dept.name}
                      </span>
                      <span className="ml-auto font-medium">{dept.value}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Attendance Trends ──────────────────────────────────────── */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-semibold">
              Attendance Overview (30 Days)
            </CardTitle>
            <Link href="/post-hiring/attendance">
              <Button variant="ghost" size="sm" className="text-xs">
                Full Report
                <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-[200px] w-full rounded-xl" />
          ) : trends.length === 0 ? (
            <div className="flex items-center justify-center h-[200px] text-sm text-muted-foreground">
              No attendance data available yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart
                data={trends}
                margin={{ top: 5, right: 20, left: 0, bottom: 5 }}
              >
                <defs>
                  <linearGradient id="colorPresent" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorLate" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorAbsent" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#f1f5f9"
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11 }}
                  stroke="#94a3b8"
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#94a3b8"
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "10px",
                    border: "none",
                    boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)",
                    fontFamily: "Inter",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="present"
                  stroke="#10b981"
                  fillOpacity={1}
                  fill="url(#colorPresent)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="late"
                  stroke="#f59e0b"
                  fillOpacity={1}
                  fill="url(#colorLate)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="absent"
                  stroke="#ef4444"
                  fillOpacity={1}
                  fill="url(#colorAbsent)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* ── Bottom Row: Quick Actions + Recent Activity ─────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Quick Actions */}
        <Card className="lg:col-span-2 border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Quick Actions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              {quickActions.map((action) => (
                <Link key={action.label} href={action.href}>
                  <div className="group flex flex-col items-center gap-2 p-4 rounded-xl border border-dashed hover:border-solid hover:border-purple-200 hover:bg-purple-50/50 transition-all cursor-pointer">
                    <div
                      className={`flex items-center justify-center h-10 w-10 rounded-xl bg-gradient-to-br ${action.color} text-white shadow-sm group-hover:scale-110 transition-transform duration-200`}
                    >
                      <action.icon className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                      {action.label}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Recent Activity */}
        <Card className="lg:col-span-3 border-0 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-semibold">
                Recent Activity
              </CardTitle>
              <Badge variant="secondary" className="text-xs">
                Last 7 days
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-4">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-8 w-8 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {recentActivity.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 group hover:bg-muted/50 rounded-lg p-2 -mx-2 transition-colors"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-purple-100 to-blue-100 text-xs font-bold text-secondary shrink-0">
                      {item.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {item.action}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.name} · {item.time}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Pending Actions Summary ────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Link href="/post-hiring/documents">
          <Card className="border-0 shadow-sm card-hover group cursor-pointer">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 group-hover:scale-110 transition-transform">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-2xl font-bold">0</p>
                <p className="text-xs text-muted-foreground">
                  Documents to verify
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/post-hiring/leaves">
          <Card className="border-0 shadow-sm card-hover group cursor-pointer">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 group-hover:scale-110 transition-transform">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div>
                <p className="text-2xl font-bold">0</p>
                <p className="text-xs text-muted-foreground">
                  Leave requests pending
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/post-hiring/probation">
          <Card className="border-0 shadow-sm card-hover group cursor-pointer">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600 group-hover:scale-110 transition-transform">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-2xl font-bold">0</p>
                <p className="text-xs text-muted-foreground">
                  Probation reviews due
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/post-hiring/onboarding">
          <Card className="border-0 shadow-sm card-hover group cursor-pointer">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-600 group-hover:scale-110 transition-transform">
                <ClipboardList className="h-5 w-5" />
              </div>
              <div>
                <p className="text-2xl font-bold">0</p>
                <p className="text-xs text-muted-foreground">
                  Onboarding tasks pending
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>
    </div>
  );
}
