"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { ActivityFeed } from "@/components/ats/activity-feed";
import { ROUND_LABEL, ScheduleDialog } from "@/components/ats/schedule-dialog";
import { ScoreDialog } from "@/components/ats/score-dialog";
import { ScoreBar, ScoreRing } from "@/components/ats/score";
import { SkillChips } from "@/components/ats/skill-chips";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  applicationResumeUrl, createOfferForApplication, getApplication, overrideScore, rescoreApplication,
  setApplicationStatus, type ApplicationDetail, type InterviewRound, type RoundType,
} from "@/lib/api/ats";
import { fmtDate, fmtDateTime, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

const ORDER: RoundType[] = ["HR", "Technical", "CEO"];

function RoundCard({ type, round, locked, onSchedule, canSchedule, candidateName, onScored }: {
  type: RoundType; round?: InterviewRound; locked: boolean; canSchedule: boolean; onSchedule: () => void;
  candidateName: string; onScored: () => void;
}) {
  const [scoreOpen, setScoreOpen] = useState(false);
  const completed = round?.status === "Completed";
  const summary = round?.evaluation?.ai?.feedback.executive_summary || round?.evaluation?.notes;
  return (
    <div className={cn("relative rounded-xl p-5", locked ? "bg-surface-container-low/60" : "bg-surface-container-lowest shadow-ambient")}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <span className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
            completed ? (round?.passed ? "bg-tertiary-fixed text-on-tertiary-fixed-variant" : "bg-error-container text-on-error-container")
              : round ? "bg-secondary-fixed text-on-secondary-fixed-variant" : "bg-surface-container-high text-outline",
          )}>
            <Icon name={completed ? (round?.passed ? "check" : "close") : round ? "pending" : locked ? "lock" : "event"} />
          </span>
          <div>
            <p className="font-headline font-bold text-primary">{ROUND_LABEL[type]}</p>
            <p className="text-xs text-on-surface-variant">
              {completed
                ? `Scored ${Number(round?.score).toFixed(1)}/10 · ${round?.interviewer_name || "Panel"} · ${fmtDate(round?.evaluated_at)}`
                : round
                  ? `${round.status} · ${fmtDateTime(round.scheduled_at)} with ${round.interviewer_name || "panel"}`
                  : locked ? "Pending previous round clearance" : "Ready to schedule"}
            </p>
          </div>
        </div>
        {round && round.status !== "Cancelled" ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {completed && <StatusBadge status={round.passed ? "Completed" : "Rejected"} label={round.passed ? "Passed" : "Below pass mark"} />}
            <Button size="sm" variant="secondary" onClick={() => setScoreOpen(true)}><Icon name="edit" className="text-[16px]" /> {completed ? "Edit Score" : "Enter Score"}</Button>
            <Link href={`/hr/interviews/${round.id}`}><Button size="sm" variant="ai"><Icon name="auto_awesome" className="text-[16px]" /> {completed ? "View" : "Analyze with AI"}</Button></Link>
          </div>
        ) : canSchedule ? (
          <Button size="sm" variant="secondary" onClick={onSchedule}>Schedule</Button>
        ) : null}
      </div>
      {summary && <p className="mt-4 rounded-lg bg-surface-container-low p-3 text-sm italic text-on-surface-variant">&ldquo;{summary}&rdquo;</p>}
      {round && (
        <ScoreDialog open={scoreOpen} onOpenChange={setScoreOpen} roundId={round.id} title={`${ROUND_LABEL[type]} for ${candidateName}`}
          currentScore={round.score} currentNotes={round.evaluation?.notes} onSaved={onScored} />
      )}
    </div>
  );
}

export default function CandidateProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [app, setApp] = useState<ApplicationDetail | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideValue, setOverrideValue] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [offerOpen, setOfferOpen] = useState(false);
  const [offer, setOffer] = useState({ salary: "", joining_date: "", expiry_date: "", designation: "", department: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setApp(await getApplication(id));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (app && (app.screening_status === "Pending" || app.screening_status === "Processing")) {
      const t = setTimeout(load, 4000);
      return () => clearTimeout(t);
    }
  }, [app, load]);

  if (!app) {
    return <div className="space-y-6"><div className="skeleton h-24 w-full" /><div className="skeleton h-96 w-full" /></div>;
  }

  const name = `${app.candidate.first_name} ${app.candidate.last_name}`.trim();
  const breakdown = app.score_breakdown;
  const parsed = breakdown?.candidate_profile || app.profile?.parsed_profile || null;
  const closed = ["Rejected", "Withdrawn", "Hired"].includes(app.status);
  const roundsByType = Object.fromEntries(app.rounds.filter((r) => r.status !== "Cancelled").map((r) => [r.round_type, r])) as Partial<Record<RoundType, InterviewRound>>;

  const act = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      await load();
      return true;
    } catch (err) {
      toast.error((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openResume = async () => {
    try {
      const { url } = await applicationResumeUrl(app.id);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const openOffer = () => {
    const join = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
    const expiry = new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10);
    setOffer({ salary: String(app.job.salary_max || app.job.salary_min || ""), joining_date: join, expiry_date: expiry, designation: app.job.title, department: app.job.department || "" });
    setOfferOpen(true);
  };

  return (
    <div className="space-y-8">
      <Link href="/hr/candidates" className="inline-flex items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-primary">
        <Icon name="arrow_back" className="text-[18px]" /> Candidates
      </Link>

      <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <StatusBadge status={app.status} label={app.stage_label} />
            <span className="flex items-center gap-1 text-xs text-on-surface-variant"><Icon name="schedule" className="text-[14px]" /> Applied {timeAgo(app.applied_at)}</span>
          </div>
          <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">{name}</h1>
          <p className="mt-1 text-lg text-on-surface-variant">{app.job.title} — {app.job.location || app.job.work_mode} · {app.job.req_code}</p>
        </div>
        {!closed && (
          <div className="flex flex-wrap gap-3">
            <Button variant="destructive" onClick={() => setRejectOpen(true)}>Reject</Button>
            {app.status === "Finalist" ? (
              <Button onClick={openOffer}><Icon name="contract" className="text-[18px]" /> Create Offer</Button>
            ) : app.status === "Offered" ? (
              <Link href="/post-hiring/offers"><Button variant="secondary">View Offer</Button></Link>
            ) : (
              <Button onClick={() => setScheduleOpen(true)} disabled={!app.next_round}>
                Schedule Next Round <Icon name="calendar_today" className="text-[18px]" />
              </Button>
            )}
          </div>
        )}
      </header>

      {app.status === "Rejected" && app.rejection_reason && (
        <div className="rounded-xl bg-error-container/50 p-4 text-sm text-on-error-container"><b>Rejection reason:</b> {app.rejection_reason}</div>
      )}

      <div className="grid gap-8 xl:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-headline text-xl font-bold text-primary">
                <Icon name="psychology" className="text-on-tertiary-container" /> Resume Match
              </h2>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => act(() => rescoreApplication(app.id), "Re-scoring queued")} disabled={busy}>
                  <Icon name="refresh" className="text-[16px]" /> Re-score
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setOverrideValue(String(app.match_score ?? "")); setOverrideOpen(true); }} disabled={app.match_score == null}>
                  <Icon name="tune" className="text-[16px]" /> Override
                </Button>
              </div>
            </div>
            {app.screening_status !== "Completed" ? (
              <div className="flex items-center gap-4 rounded-xl bg-surface-container-low p-5">
                {app.screening_status === "Failed" ? <Icon name="error" className="text-error" /> : <span className="h-8 w-8 animate-spin rounded-full border-4 border-secondary/20 border-t-secondary" />}
                <div>
                  <p className="font-bold text-on-surface">{app.screening_status === "Failed" ? "Scoring failed" : "Scoring in progress…"}</p>
                  <p className="text-xs text-on-surface-variant">{app.screening_error || "Reading the resume and comparing it with the job."}</p>
                </div>
              </div>
            ) : (
              <div className="grid gap-8 md:grid-cols-[auto_1fr]">
                <div className="flex flex-col items-center gap-4">
                  <ScoreRing value={app.match_score} size={150} />
                  <div className="grid w-full grid-cols-2 gap-2 text-center">
                    <div className="rounded-lg bg-surface-container-low p-2">
                      <p className="meta-label text-[9px]">Interview</p>
                      <p className="font-headline font-extrabold text-primary">{app.interview_score != null ? `${Number(app.interview_score).toFixed(1)}/10` : "—"}</p>
                    </div>
                    <div className="rounded-lg bg-tertiary-fixed/60 p-2">
                      <p className="meta-label text-[9px] text-on-tertiary-fixed-variant">Combined</p>
                      <p className="font-headline font-extrabold text-on-tertiary-fixed-variant">{app.combined_score != null ? `${Math.round(Number(app.combined_score))}%` : "—"}</p>
                    </div>
                  </div>
                </div>
                <div className="space-y-5">
                  <ScoreBar label="Skill Match" value={breakdown?.skills?.score} weight={breakdown?.skills?.weight} hint="How many of the job's required skills the candidate has" />
                  <ScoreBar label="Experience Context" value={breakdown?.experience_context?.score} weight={breakdown?.experience_context?.weight} hint="How closely past work matches this job's responsibilities" />
                  <ScoreBar label="Years of Experience" value={breakdown?.years_experience?.score} weight={breakdown?.years_experience?.weight} />
                  <ScoreBar label="Education" value={breakdown?.education?.score} weight={breakdown?.education?.weight} />
                  {app.knockout_reason && (
                    <p className={cn("rounded-lg p-3 text-sm", app.knockout_failed ? "bg-error-container/50 text-on-error-container" : "bg-warning-light text-warning")}>
                      <Icon name="info" className="mr-1 align-[-3px] text-[16px]" />{app.knockout_reason}
                    </p>
                  )}
                </div>
              </div>
            )}
            {app.explanation && <p className="mt-6 rounded-lg bg-surface-container-low p-4 text-sm leading-relaxed text-on-surface-variant">{app.explanation}</p>}
            {breakdown?.skills && (
              <div className="mt-6 grid gap-6 md:grid-cols-2">
                <div>
                  <p className="meta-label mb-2">Matched Skills</p>
                  <SkillChips skills={[...breakdown.skills.matched, ...(breakdown.skills.semantic_matched || [])]} tone="match" />
                </div>
                <div>
                  <p className="meta-label mb-2">Missing Skills</p>
                  <SkillChips skills={breakdown.skills.missing} tone="missing" />
                </div>
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="font-headline text-xl font-bold text-primary">Interview Rounds</h2>
            {ORDER.map((type, i) => {
              const prev = i === 0 ? undefined : roundsByType[ORDER[i - 1]];
              const locked = i > 0 && prev?.passed !== true;
              return (
                <RoundCard
                  key={type}
                  type={type}
                  round={roundsByType[type]}
                  locked={locked}
                  canSchedule={!closed && app.next_round === type}
                  onSchedule={() => setScheduleOpen(true)}
                  candidateName={name}
                  onScored={load}
                />
              );
            })}
          </section>

          {Object.keys(app.answers || {}).length > 0 && (
            <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <h2 className="mb-4 font-headline text-lg font-bold text-primary">Screening Answers</h2>
              <dl className="space-y-3">
                {app.job.custom_questions.map((q) => (
                  <div key={q.id}>
                    <dt className="meta-label">{q.question}</dt>
                    <dd className="text-sm text-on-surface">{app.answers[q.id] || "—"}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>

        <aside className="space-y-6">
          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h3 className="mb-4 font-headline text-lg font-bold text-primary">{name}</h3>
            <ul className="space-y-3 text-sm">
              <li className="flex items-center gap-3 text-on-surface-variant"><Icon name="mail" className="text-[18px]" /><a className="hover:text-secondary" href={`mailto:${app.candidate.email}`}>{app.candidate.email}</a></li>
              {app.candidate.phone && <li className="flex items-center gap-3 text-on-surface-variant"><Icon name="call" className="text-[18px]" />{app.candidate.phone}</li>}
              {(parsed?.contact?.linkedin || parsed?.contact?.github) && (
                <li className="flex items-center gap-3 text-on-surface-variant"><Icon name="link" className="text-[18px]" />{parsed?.contact?.linkedin || parsed?.contact?.github}</li>
              )}
              {app.resume_filename && (
                <li>
                  <button onClick={openResume} className="flex w-full items-center gap-3 rounded-lg bg-surface-container-low p-3 text-left font-semibold text-primary hover:bg-surface-container-high">
                    <Icon name="description" className="text-[18px] text-secondary" />
                    <span className="flex-1 truncate">{app.resume_filename}</span>
                    <Icon name="open_in_new" className="text-[16px] text-outline" />
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h3 className="mb-4 font-headline text-lg font-bold text-primary">Top Skills</h3>
            <SkillChips skills={parsed?.skills || app.profile?.skills || []} max={16} />
          </div>

          {!!parsed?.experience?.length && (
            <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <h3 className="mb-4 font-headline text-lg font-bold text-primary">Experience</h3>
              <ul className="space-y-3">
                {parsed.experience.slice(0, 5).map((e, i) => (
                  <li key={i}>
                    <p className="text-sm font-semibold text-on-surface">{e.designation || "Role"}{e.company ? ` · ${e.company}` : ""}</p>
                    <p className="text-xs text-on-surface-variant">{[e.start_date, e.end_date].filter(Boolean).join(" – ")}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h3 className="mb-4 font-headline text-lg font-bold text-primary">Recent Activity</h3>
            <ActivityFeed items={app.activity || []} />
          </div>
        </aside>
      </div>

      <ScheduleDialog open={scheduleOpen} onOpenChange={setScheduleOpen} applicationId={app.id} roundType={app.next_round} candidateName={name} onScheduled={load} />

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">Reject {name}?</DialogTitle>
            <DialogDescription>The candidate is notified by email when auto-email is on. The reason stays internal.</DialogDescription>
          </DialogHeader>
          <Field label="Internal reason" htmlFor="reason"><Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Missing required cloud experience" /></Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={busy} onClick={async () => { if (await act(() => setApplicationStatus(app.id, "Rejected", reason || undefined), "Candidate rejected")) setRejectOpen(false); }}>Reject Candidate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={overrideOpen} onOpenChange={setOverrideOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">Override match score</DialogTitle>
            <DialogDescription>Your correction is kept when scores are refreshed.</DialogDescription>
          </DialogHeader>
          <Field label="Corrected score (0–100)" htmlFor="ov"><Input id="ov" type="number" min={0} max={100} value={overrideValue} onChange={(e) => setOverrideValue(e.target.value)} /></Field>
          <Field label="Why?" htmlFor="ovr"><Textarea id="ovr" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="e.g. Strong domain experience the parser missed" /></Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOverrideOpen(false)}>Cancel</Button>
            <Button disabled={busy || overrideValue === ""} onClick={async () => { if (await act(() => overrideScore(app.id, Number(overrideValue), overrideReason || undefined), "Score overridden")) setOverrideOpen(false); }}>Save Override</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={offerOpen} onOpenChange={setOfferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">Create offer for {name}</DialogTitle>
            <DialogDescription>Generates the PDF offer letter, emails the candidate and moves them to the Offers module.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Designation" htmlFor="des"><Input id="des" value={offer.designation} onChange={(e) => setOffer({ ...offer, designation: e.target.value })} /></Field>
            <Field label="Department" htmlFor="dep"><Input id="dep" value={offer.department} onChange={(e) => setOffer({ ...offer, department: e.target.value })} /></Field>
            <Field label="Monthly salary (PKR)" htmlFor="sal"><Input id="sal" type="number" min={1} value={offer.salary} onChange={(e) => setOffer({ ...offer, salary: e.target.value })} /></Field>
            <Field label="Joining date" htmlFor="join"><Input id="join" type="date" value={offer.joining_date} onChange={(e) => setOffer({ ...offer, joining_date: e.target.value })} /></Field>
            <Field label="Offer expires" htmlFor="exp" hint="Must be after the joining date"><Input id="exp" type="date" value={offer.expiry_date} onChange={(e) => setOffer({ ...offer, expiry_date: e.target.value })} /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOfferOpen(false)}>Cancel</Button>
            <Button disabled={busy || !offer.salary} onClick={async () => {
              if (await act(() => createOfferForApplication(app.id, { ...offer, salary: Number(offer.salary) }), "Offer letter sent")) setOfferOpen(false);
            }}>Send Offer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
