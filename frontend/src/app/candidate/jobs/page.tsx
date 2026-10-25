"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { JobCard } from "@/components/ats/job-card";
import { Icon } from "@/components/icon";
import { PageHeader } from "@/components/ui/page-header";
import { listJobs, myApplications, type Job } from "@/lib/api/ats";

function JobsInner() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [mode, setMode] = useState("all");
  const [jobs, setJobs] = useState<Job[] | null>(null);

  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  useEffect(() => {
    Promise.all([listJobs(), myApplications().catch(() => [])])
      .then(([all, mine]) => {
        const applied = new Map(mine.map((a) => [a.job_id, a]));
        setJobs(all.map((j) => ({ ...j, my_application: applied.has(j.id) ? { id: applied.get(j.id)!.id, status: applied.get(j.id)!.status, applied_at: applied.get(j.id)!.applied_at } : null })));
      })
      .catch((e) => { toast.error(e.message); setJobs([]); });
  }, []);

  const shown = useMemo(() => (jobs ?? []).filter((j) => {
    const needle = q.toLowerCase();
    const text = `${j.title} ${j.department ?? ""} ${j.location ?? ""} ${j.skills.join(" ")}`.toLowerCase();
    return (!needle || text.includes(needle)) && (mode === "all" || j.work_mode === mode);
  }), [jobs, q, mode]);

  return (
    <div className="space-y-8">
      <PageHeader title="Open Roles" description="Every published position. Apply with your profile resume in one click." />
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title, skill or location" className="h-11 w-full rounded-lg bg-surface-container-highest/70 pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-secondary/30" />
        </div>
        <div className="flex gap-2">
          {["all", "Remote", "Hybrid", "Onsite"].map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`rounded-full px-4 py-2 text-sm font-semibold transition ${mode === m ? "bg-primary text-white" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}>
              {m === "all" ? "All" : m}
            </button>
          ))}
        </div>
      </div>
      {!jobs ? (
        <div className="grid gap-6 md:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-52" />)}</div>
      ) : shown.length ? (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">{shown.map((j) => <JobCard key={j.id} job={j} />)}</div>
      ) : (
        <p className="text-on-surface-variant">No roles match your search.</p>
      )}
    </div>
  );
}

export default function CandidateJobsPage() {
  return <Suspense><JobsInner /></Suspense>;
}
