"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  downloadRankedCsv, getApplication, listApplications, listJobs, refreshEngine,
  type Job, type Paged, type RankedApplication, type RoundType,
} from "@/lib/api/ats";
import { cn } from "@/lib/utils";
import { ScheduleDialog } from "./schedule-dialog";
import { ScorePill } from "./score";

const STAGES = [
  { value: "active", label: "All active" },
  { value: "all", label: "All stages" },
  { value: "Screening", label: "Screening" },
  { value: "interviewing", label: "Interviewing" },
  { value: "Finalist", label: "Finalists" },
  { value: "Offered", label: "Offer sent" },
  { value: "Hired", label: "Hired" },
  { value: "Rejected", label: "Rejected" },
];

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

export function RankedTable({ pageSize = 8, initialQuery = "", showFilters = true, title = "Ranked Candidates", fixedJobId }: {
  pageSize?: number; initialQuery?: string; showFilters?: boolean; title?: string; fixedJobId?: string;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState<string>(fixedJobId ?? "all");
  const [stage, setStage] = useState<string>("active");
  const [q, setQ] = useState(initialQuery);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<RankedApplication> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scheduleFor, setScheduleFor] = useState<{ id: string; name: string; round: RoundType | null } | null>(null);

  useEffect(() => setQ(initialQuery), [initialQuery]);

  useEffect(() => {
    if (!fixedJobId) listJobs().then(setJobs).catch(() => setJobs([]));
  }, [fixedJobId]);

  const params = useCallback(() => ({
    job_id: jobId === "all" ? undefined : jobId,
    stage: stage === "all" ? undefined : stage,
    q: q || undefined,
  }), [jobId, stage, q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await listApplications({ ...params(), page, page_size: pageSize }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [params, page, pageSize]);

  useEffect(() => { load(); }, [load]);

  // Poll while any visible row is still being scored; announce when a refresh finishes
  const scoring = !!data?.items.some((r) => r.screening_status === "Pending" || r.screening_status === "Processing");
  useEffect(() => {
    if (scoring) {
      const t = setTimeout(load, 3000);
      return () => clearTimeout(t);
    }
    if (refreshing && data) {
      setRefreshing(false);
      toast.success("Scores refreshed");
    }
  }, [scoring, data, load, refreshing]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const { count } = await refreshEngine(jobId === "all" ? undefined : jobId);
      if (!count) {
        setRefreshing(false);
        toast.info("There are no open candidates to re-score.");
        return;
      }
      toast.info(`Re-scoring ${count} candidate${count === 1 ? "" : "s"}…`);
      await load();
    } catch (err) {
      setRefreshing(false);
      toast.error((err as Error).message);
    }
  };

  const openSchedule = async (row: RankedApplication) => {
    try {
      const detail = await getApplication(row.id);
      if (!detail.next_round) {
        toast.info("No round can be scheduled — the current round is pending or below threshold.");
        return;
      }
      setScheduleFor({ id: row.id, name: row.candidate_name, round: detail.next_round });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  return (
    <section className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-headline text-2xl font-extrabold tracking-tight text-primary">{title}</h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-on-surface-variant">
            <span className="h-2 w-2 animate-pulse rounded-full bg-on-tertiary-container" />
            Sorted by how well each candidate matches the job.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => downloadRankedCsv(params()).catch((e) => toast.error(e.message))}>
            <Icon name="download" className="text-[18px]" /> Export CSV
          </Button>
          <Button variant="ai" onClick={onRefresh} disabled={refreshing}>
            <Icon name="refresh" className={cn("text-[18px]", refreshing && "animate-spin")} /> {refreshing ? "Refreshing…" : "Refresh Scores"}
          </Button>
        </div>
      </div>

      {showFilters && (
        <div className={cn("grid gap-3", fixedJobId ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
          {!fixedJobId && <Select value={jobId} onValueChange={(v) => { setJobId(v); setPage(1); }}>
            <SelectTrigger><SelectValue placeholder="All jobs" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All jobs</SelectItem>
              {jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title} · {j.req_code}</SelectItem>)}
            </SelectContent>
          </Select>}
          <Select value={stage} onValueChange={(v) => { setStage(v); setPage(1); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{STAGES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
          </Select>
          <div className="relative">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline" />
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
              placeholder="Filter by name, email or job"
              className="h-10 w-full rounded-lg bg-surface-container-highest/70 pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-secondary/30"
            />
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <thead className="bg-surface-container-low">
              <tr>
                {["#", "Candidate Name", "Match Score", "Job Position", "Current Stage", "Action"].map((h, i) => (
                  <th key={h} className={cn("meta-label px-6 py-4", i === 5 && "text-right")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}><td colSpan={6} className="px-6 py-4"><div className="skeleton h-8 w-full" /></td></tr>
                ))
              ) : data && data.items.length ? (
                data.items.map((row) => (
                  <tr key={row.id} className="group transition-colors hover:bg-surface-container-low">
                    <td className="px-6 py-5 font-headline text-sm font-bold text-outline">{row.rank}</td>
                    <td className="px-6 py-5">
                      <Link href={`/hr/candidates/${row.id}`} className="flex items-center gap-4">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary-fixed font-headline text-sm font-bold text-on-secondary-fixed-variant">
                          {initials(row.candidate_name)}
                        </span>
                        <span>
                          <span className="block font-bold text-primary group-hover:text-secondary">{row.candidate_name}</span>
                          <span className="text-xs text-on-surface-variant">{row.candidate_email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2">
                        <ScorePill value={row.combined_score ?? row.match_score} />
                        {(row.screening_status === "Pending" || row.screening_status === "Processing") && (
                          <Icon name="progress_activity" className="animate-spin text-[18px] text-secondary" />
                        )}
                        {row.knockout_failed && <Icon name="warning" className="text-[18px] text-warning" />}
                        {row.screening_status === "Failed" && <span className="text-xs font-semibold text-error">Scoring failed</span>}
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <p className="text-sm font-semibold text-on-surface">{row.job?.title}</p>
                      <p className="text-[10px] font-bold uppercase text-outline">{row.job?.req_code}</p>
                    </td>
                    <td className="px-6 py-5"><StatusBadge status={row.status} label={row.stage_label} /></td>
                    <td className="px-6 py-5 text-right">
                      {["Rejected", "Withdrawn", "Hired", "Offered", "Finalist"].includes(row.status) ? (
                        <Link href={`/hr/candidates/${row.id}`} className="text-sm font-bold text-secondary hover:underline">View</Link>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => openSchedule(row)}>Schedule Interview</Button>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center">
                    <Icon name="person_search" className="mb-2 text-4xl text-outline" />
                    <p className="font-headline font-bold text-primary">No candidates yet</p>
                    <p className="text-sm text-on-surface-variant">Publish a job — applications are scored automatically as they arrive.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between bg-surface-container-low/50 px-6 py-4">
          <p className="text-xs font-medium text-on-surface-variant">
            Showing {data?.items.length ?? 0} of {data?.total ?? 0} ranked candidates
          </p>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg p-2 text-outline hover:bg-surface-container-high disabled:opacity-40" aria-label="Previous page">
              <Icon name="chevron_left" />
            </button>
            <span className="text-sm font-bold text-primary">{page} / {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg p-2 text-outline hover:bg-surface-container-high disabled:opacity-40" aria-label="Next page">
              <Icon name="chevron_right" />
            </button>
          </div>
        </div>
      </div>

      {scheduleFor && (
        <ScheduleDialog
          open={!!scheduleFor}
          onOpenChange={(o) => !o && setScheduleFor(null)}
          applicationId={scheduleFor.id}
          roundType={scheduleFor.round}
          candidateName={scheduleFor.name}
          onScheduled={load}
        />
      )}
    </section>
  );
}
