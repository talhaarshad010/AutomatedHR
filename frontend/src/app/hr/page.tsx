"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ActivityFeed } from "@/components/ats/activity-feed";
import { RankedTable } from "@/components/ats/ranked-table";
import { KPICard } from "@/components/ui/kpi-card";
import { PageHeader } from "@/components/ui/page-header";
import { getAtsDashboard, type AtsDashboard } from "@/lib/api/ats";

export default function HrDashboard() {
  const [data, setData] = useState<AtsDashboard | null>(null);

  useEffect(() => {
    getAtsDashboard().then(setData).catch((e) => toast.error(e.message));
  }, []);

  const k = data?.kpis;
  return (
    <div className="space-y-10">
      <PageHeader title="Recruitment Dashboard" description="Candidates, open jobs and upcoming interviews at a glance." />
      <section className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <KPICard
          title="Total Candidates"
          value={k?.total_candidates ?? 0}
          loading={!data}
          color="primary"
          trend={k?.weekly_change_pct != null ? { value: k.weekly_change_pct, isPositive: k.weekly_change_pct >= 0 } : undefined}
          caption={k ? `+${k.new_this_week} this week` : undefined}
        />
        <KPICard title="In Final Rounds" value={k?.in_final_rounds ?? 0} loading={!data} color="secondary" caption={k ? `${k.in_screening} in screening` : undefined} />
        <div className="relative overflow-hidden rounded-xl bg-cta-gradient p-6 text-white shadow-float">
          <div className="relative z-10">
            <p className="meta-label mb-1 text-on-primary-container">Open Jobs</p>
            <div className="flex items-end justify-between">
              <h3 className="font-headline text-4xl font-extrabold">{k?.open_jobs ?? "—"}</h3>
              <Link href="/hr/jobs" className="rounded-full bg-white/10 px-3 py-1.5 text-xs ring-1 ring-white/20 transition-colors hover:bg-white/20">View All</Link>
            </div>
            {k && <p className="mt-2 text-xs text-on-primary-container">{k.draft_jobs} drafts · {k.upcoming_interviews} interviews upcoming</p>}
          </div>
          <div className="absolute -bottom-4 -right-4 h-32 w-32 rounded-full bg-secondary/20 blur-2xl" />
        </div>
      </section>

      <div className="grid gap-10 xl:grid-cols-[1fr_320px]">
        <RankedTable />
        <aside className="space-y-6">
          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h3 className="mb-4 font-headline text-lg font-bold text-primary">Hiring Funnel</h3>
            <div className="space-y-3">
              {(data?.funnel ?? []).map((f) => {
                const max = Math.max(1, data?.funnel[0]?.count ?? 1);
                return (
                  <div key={f.stage}>
                    <div className="mb-1 flex justify-between text-xs font-semibold">
                      <span className="text-on-surface-variant">{f.stage}</span>
                      <span className="text-primary">{f.count}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-container-high">
                      <div className="h-full rounded-full bg-ai-gradient" style={{ width: `${(100 * f.count) / max}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h3 className="mb-4 font-headline text-lg font-bold text-primary">Recent Activity</h3>
            <ActivityFeed items={data?.recent_activity ?? []} />
          </div>
        </aside>
      </div>
    </div>
  );
}
