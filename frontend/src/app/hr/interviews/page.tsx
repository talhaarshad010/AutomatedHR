"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ScoreDialog } from "@/components/ats/score-dialog";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listInterviews, updateInterview, type InterviewRound } from "@/lib/api/ats";
import { fmtDate } from "@/lib/format";
import { format, parseISO } from "date-fns";

export default function InterviewsPage() {
  const [tab, setTab] = useState<"upcoming" | "completed" | "all">("upcoming");
  const [rounds, setRounds] = useState<InterviewRound[] | null>(null);
  const [scoring, setScoring] = useState<InterviewRound | null>(null);

  const load = useCallback(async () => {
    try {
      setRounds(await listInterviews(
        tab === "upcoming" ? { upcoming: true } : tab === "completed" ? { status: "Completed" } : {},
      ));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const grouped = useMemo(() => {
    const out: Record<string, InterviewRound[]> = {};
    for (const r of rounds ?? []) (out[r.scheduled_at.slice(0, 10)] ||= []).push(r);
    return Object.entries(out).sort(([a], [b]) => (tab === "completed" ? b.localeCompare(a) : a.localeCompare(b)));
  }, [rounds, tab]);

  const cancel = async (r: InterviewRound) => {
    if (!confirm(`Cancel the ${r.round_label} with ${r.candidate_name}?`)) return;
    try {
      await updateInterview(r.id, { status: "Cancelled" });
      toast.success("Interview cancelled — the round can be rescheduled.");
      load();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Interviews" description="Schedule rounds and score each one manually or with AI." />
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="completed">Completed</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      {!rounds ? (
        <div className="skeleton h-64 w-full" />
      ) : !rounds.length ? (
        <div className="rounded-xl bg-surface-container-lowest p-16 text-center shadow-ambient">
          <Icon name="event_available" className="mb-2 text-4xl text-outline" />
          <p className="font-headline font-bold text-primary">Nothing scheduled</p>
          <p className="text-sm text-on-surface-variant">Schedule rounds from the ranked candidates list or a candidate profile.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map(([day, items]) => (
            <section key={day} className="space-y-3">
              <h2 className="meta-label">{fmtDate(day, "EEEE, d MMMM yyyy")}</h2>
              <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">
                {items.map((r) => (
                  <div key={r.id} className="flex flex-col gap-4 p-5 transition-colors hover:bg-surface-container-low md:flex-row md:items-center">
                    <div className="w-20 shrink-0">
                      <p className="font-headline text-lg font-extrabold text-primary">{format(parseISO(r.scheduled_at), "HH:mm")}</p>
                      <p className="text-xs text-on-surface-variant">{r.duration_minutes} min</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link href={`/hr/candidates/${r.application_id}`} className="font-bold text-primary hover:text-secondary">{r.candidate_name}</Link>
                      <p className="text-sm text-on-surface-variant">{r.round_label} · {r.job_title} ({r.req_code}) · {r.interviewer_name || "Panel"}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {r.status === "Completed" ? (
                        <span className="rounded-md bg-tertiary-fixed px-2.5 py-1 font-headline text-sm font-extrabold text-on-tertiary-fixed-variant">{Number(r.score).toFixed(1)}/10</span>
                      ) : (
                        <StatusBadge status={r.status} />
                      )}
                      {r.meeting_link && r.status === "Scheduled" && (
                        <a href={r.meeting_link} target="_blank" rel="noreferrer"><Button size="sm" variant="outline"><Icon name="videocam" className="text-[16px]" /> Join</Button></a>
                      )}
                      {r.status !== "Cancelled" && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => setScoring(r)}>
                            <Icon name="edit" className="text-[16px]" /> {r.status === "Completed" ? "Edit Score" : "Enter Score"}
                          </Button>
                          <Link href={`/hr/interviews/${r.id}`}>
                            <Button size="sm" variant="ai"><Icon name="auto_awesome" className="text-[16px]" /> {r.status === "Completed" ? "View Evaluation" : "Analyze with AI"}</Button>
                          </Link>
                        </>
                      )}
                      {r.status === "Scheduled" && (
                        <Button size="icon" variant="ghost" onClick={() => cancel(r)} aria-label="Cancel interview"><Icon name="event_busy" /></Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {scoring && (
        <ScoreDialog
          open={!!scoring}
          onOpenChange={(o) => !o && setScoring(null)}
          roundId={scoring.id}
          title={`${scoring.round_label} for ${scoring.candidate_name}`}
          currentScore={scoring.score}
          currentNotes={scoring.evaluation?.notes}
          onSaved={load}
        />
      )}
    </div>
  );
}
