"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import PostHiringAnalytics from "@/app/post-hiring/analytics/page";
import { KPICard } from "@/components/ui/kpi-card";
import { PageHeader } from "@/components/ui/page-header";
import { getAtsDashboard, type AtsDashboard } from "@/lib/api/ats";

const BAR = "#006492";
const BAR_SOFT = "#58bcfd";

export default function AnalyticsPage() {
  const [data, setData] = useState<AtsDashboard | null>(null);

  useEffect(() => {
    getAtsDashboard().then(setData).catch((e) => toast.error(e.message));
  }, []);

  const k = data?.kpis;
  return (
    <div className="space-y-10">
      <PageHeader title="Analytics" description="Recruiting funnel, AI score distribution and post-hiring trends." />

      <section className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <KPICard title="Avg Match Score" value={k?.avg_match_score ?? 0} suffix="%" decimals={1} loading={!data} color="primary" />
        <KPICard title="Interviewing" value={k?.interviewing ?? 0} loading={!data} color="secondary" />
        <KPICard title="Offers Out" value={k?.offers_out ?? 0} loading={!data} color="teal" />
        <KPICard title="Hired" value={k?.hired ?? 0} loading={!data} color="emerald" />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
          <h2 className="mb-1 font-headline text-lg font-bold text-primary">Hiring Funnel</h2>
          <p className="mb-6 text-sm text-on-surface-variant">Candidates who reached each stage</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.funnel ?? []} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid horizontal={false} stroke="#e0e3e5" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#44474c" }} />
                <YAxis type="category" dataKey="stage" tick={{ fontSize: 12, fill: "#44474c" }} width={96} />
                <Tooltip cursor={{ fill: "#f2f4f6" }} />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {(data?.funnel ?? []).map((_, i) => <Cell key={i} fill={i === 0 ? BAR : BAR_SOFT} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
          <h2 className="mb-1 font-headline text-lg font-bold text-primary">Match Score Distribution</h2>
          <p className="mb-6 text-sm text-on-surface-variant">Resume-to-job match across all applications</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.score_distribution ?? []}>
                <CartesianGrid vertical={false} stroke="#e0e3e5" />
                <XAxis dataKey="range" tick={{ fontSize: 12, fill: "#44474c" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#44474c" }} />
                <Tooltip cursor={{ fill: "#f2f4f6" }} />
                <Bar dataKey="count" fill="#29a195" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-headline text-2xl font-extrabold text-primary">Post-Hiring</h2>
        <PostHiringAnalytics />
      </section>
    </div>
  );
}
