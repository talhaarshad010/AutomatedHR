"use client";

import React, { useState, useEffect, useCallback } from "react";
import { format } from "date-fns";
import { 
  BarChart3, TrendingUp, Users, PieChart, Activity, Loader2
} from "lucide-react";
import { 
  Funnel, FunnelChart, Tooltip, LabelList, ResponsiveContainer, Cell,
  LineChart, Line, XAxis, YAxis, CartesianGrid, Legend
} from "recharts";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

import { 
  fetchHiringFunnel, 
  fetchAttendanceTrends,
  fetchDashboardKPIs,
  type HiringFunnelData,
  type AttendanceTrendPoint,
  type DashboardKPIs
} from "@/lib/api/endpoints";

export default function AnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [funnelData, setFunnelData] = useState<any[]>([]);
  const [attendanceData, setAttendanceData] = useState<AttendanceTrendPoint[]>([]);
  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [funnel, attendance, kpiData] = await Promise.all([
        fetchHiringFunnel().catch(() => null),
        fetchAttendanceTrends().catch(() => []),
        fetchDashboardKPIs().catch(() => null)
      ]);
      
      if (funnel) {
        // Convert to array for Recharts FunnelChart
        setFunnelData([
          { name: "Total Applicants", value: funnel.total_applicants, fill: "#3b82f6" }, // blue-500
          { name: "Shortlisted", value: funnel.shortlisted, fill: "#6366f1" }, // indigo-500
          { name: "Interviewed", value: funnel.interviewed, fill: "#8b5cf6" }, // violet-500
          { name: "Offers Sent", value: funnel.offers_sent, fill: "#d946ef" }, // fuchsia-500
          { name: "Offers Accepted", value: funnel.offers_accepted, fill: "#ec4899" }, // pink-500
          { name: "Hired", value: funnel.hired, fill: "#10b981" }, // emerald-500
        ]);
      }
      
      // Format dates for nicer X axis
      const formattedAttendance = attendance.map(item => ({
        ...item,
        formattedDate: format(new Date(item.date), "MMM d")
      }));
      setAttendanceData(formattedAttendance);
      
      setKpis(kpiData);
      
    } catch {
      // Handle gracefully
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="HR Analytics"
          description="Insights and metrics across recruitment and operations"
          icon={BarChart3}
        />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-[400px] rounded-xl" />
          <Skeleton className="h-[400px] rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      <PageHeader
        title="HR Analytics"
        description="Comprehensive insights across recruitment, attendance, and employee operations"
        icon={BarChart3}
      />

      {/* KPI Summary Cards */}
      {kpis && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-0 shadow-sm bg-gradient-to-br from-blue-50 to-white">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">Total Employees</p>
                  <p className="text-3xl font-bold">{kpis.total_employees}</p>
                </div>
                <div className="p-3 bg-blue-100 text-blue-600 rounded-xl">
                  <Users className="h-5 w-5" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="border-0 shadow-sm bg-gradient-to-br from-indigo-50 to-white">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">Pending Offers</p>
                  <p className="text-3xl font-bold">{kpis.pending_offers}</p>
                </div>
                <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl">
                  <TrendingUp className="h-5 w-5" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="border-0 shadow-sm bg-gradient-to-br from-purple-50 to-white">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">Onboarding</p>
                  <p className="text-3xl font-bold">{kpis.onboarding_candidates}</p>
                </div>
                <div className="p-3 bg-purple-100 text-purple-600 rounded-xl">
                  <Activity className="h-5 w-5" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="border-0 shadow-sm bg-gradient-to-br from-emerald-50 to-white">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">Pending Leaves</p>
                  <p className="text-3xl font-bold">{kpis.pending_leave_requests}</p>
                </div>
                <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl">
                  <PieChart className="h-5 w-5" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── Hiring Funnel Chart ──────────────────────────────────── */}
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle>Hiring Funnel</CardTitle>
            <CardDescription>Conversion rates from applicant to hired</CardDescription>
          </CardHeader>
          <CardContent className="h-[400px]">
            {funnelData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-muted-foreground">
                No hiring data available
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <FunnelChart>
                  <Tooltip 
                    contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)" }}
                    itemStyle={{ fontWeight: 500 }}
                  />
                  <Funnel
                    dataKey="value"
                    data={funnelData}
                    isAnimationActive
                  >
                    <LabelList position="right" fill="#000" stroke="none" dataKey="name" className="text-sm font-medium" />
                  </Funnel>
                </FunnelChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* ── Attendance Trends Line Chart ─────────────────────────── */}
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle>Attendance Trends</CardTitle>
            <CardDescription>Daily attendance distribution over time</CardDescription>
          </CardHeader>
          <CardContent className="h-[400px]">
            {attendanceData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-muted-foreground">
                No attendance data available for this month
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={attendanceData} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis 
                    dataKey="formattedDate" 
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#6b7280', fontSize: 12 }}
                    dy={10}
                  />
                  <YAxis 
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#6b7280', fontSize: 12 }}
                    dx={-10}
                  />
                  <Tooltip 
                    contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)" }}
                  />
                  <Legend wrapperStyle={{ paddingTop: "20px" }} />
                  <Line 
                    type="monotone" 
                    name="Present"
                    dataKey="present" 
                    stroke="#10b981" 
                    strokeWidth={3}
                    dot={{ r: 4, strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  />
                  <Line 
                    type="monotone" 
                    name="Late"
                    dataKey="late" 
                    stroke="#f59e0b" 
                    strokeWidth={3}
                    dot={{ r: 4, strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  />
                  <Line 
                    type="monotone" 
                    name="Absent"
                    dataKey="absent" 
                    stroke="#ef4444" 
                    strokeWidth={3}
                    dot={{ r: 4, strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  />
                  <Line 
                    type="monotone" 
                    name="On Leave"
                    dataKey="on_leave" 
                    stroke="#3b82f6" 
                    strokeWidth={3}
                    dot={{ r: 4, strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
