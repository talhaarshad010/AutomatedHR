"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { SkillChips } from "@/components/ats/skill-chips";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  analyzeTranscript, getApplication, getInterview, scoreRoundManually,
  type ApplicationDetail, type InterviewRound, type RoundEvaluation,
} from "@/lib/api/ats";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const SAMPLE = `Interviewer: Can you walk me through how you would design a rate limiter for a public API?
Candidate: Sure. I'd start by clarifying the limits per user and per IP. A token bucket in Redis works well because refills are cheap and we can use atomic Lua scripts to avoid race conditions...`;

const SCORE_LABELS: Record<string, string> = {
  technical_depth: "Technical Depth", system_design: "System Design", communication: "Communication",
  problem_solving: "Problem Solving", culture_collaboration: "Collaboration", cultural_fit: "Cultural Fit", leadership: "Leadership",
};

function scale(mode: RoundEvaluation["mode"]) {
  return mode === "technical" ? 5 : 10;
}

export default function TranscriptAnalyzerPage() {
  const { id } = useParams<{ id: string }>();
  const [round, setRound] = useState<InterviewRound | null>(null);
  const [app, setApp] = useState<ApplicationDetail | null>(null);
  const [transcript, setTranscript] = useState("");
  const [running, setRunning] = useState(false);
  const [manualScore, setManualScore] = useState("");
  const [manualNotes, setManualNotes] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await getInterview(id);
      setRound(r);
      setTranscript((t) => t || r.transcript || "");
      if (r.application) setApp(await getApplication(r.application.id));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const analyze = async () => {
    if (transcript.trim().length < 50) return toast.error("Paste the full transcript (at least 50 characters).");
    setRunning(true);
    try {
      const result = await analyzeTranscript(id, transcript);
      toast.success(result.passed ? `Round passed (${Number(result.round.score).toFixed(1)}/10) — next round unlocked` : `Scored ${Number(result.round.score).toFixed(1)}/10 — below the ${result.threshold}% threshold`);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const saveManual = async () => {
    const value = Number(manualScore);
    if (Number.isNaN(value) || value < 0 || value > 10) return toast.error("Enter a score between 0 and 10.");
    setRunning(true);
    try {
      await scoreRoundManually(id, value, manualNotes || undefined);
      toast.success("Score recorded");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  if (!round) return <div className="skeleton h-96 w-full" />;

  const ev = round.evaluation;
  const ai = ev?.ai;
  const threshold = round.settings?.promotion_threshold ?? 70;
  const resumeWeight = round.settings?.resume_weight ?? 0.4;
  const matchScore = app?.match_score ?? round.application?.match_score ?? null;
  const combined = app?.combined_score ?? round.application?.combined_score ?? null;

  return (
    <div className="space-y-8">
      <Link href={`/hr/candidates/${round.application_id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-primary">
        <Icon name="arrow_back" className="text-[18px]" /> {round.candidate_name}
      </Link>

      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">Transcript Analyzer</h1>
          <p className="mt-2 max-w-2xl text-on-surface-variant">
            AI-driven analysis of interview performance for <b>{round.candidate_name}</b> · {round.round_label} · {round.job_title} ({round.req_code}) · {fmtDateTime(round.scheduled_at)}
          </p>
        </div>
        <StatusBadge status={round.status} />
      </header>

      <div className="grid gap-8 xl:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="meta-label">Interview Data Input</p>
              <div className="flex gap-2">
                <span className="rounded-md bg-tertiary-fixed px-2 py-0.5 text-[10px] font-bold text-on-tertiary-fixed-variant">AI ENHANCED</span>
                <span className="rounded-md bg-surface-container-high px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">{round.round_type === "HR" ? "BEHAVIORAL" : "TECHNICAL"} RUBRIC</span>
              </div>
            </div>
            <Textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder={SAMPLE}
              className="min-h-[280px] font-mono text-[13px] leading-relaxed"
            />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-on-surface-variant">Prefix lines with <code>Interviewer:</code> and <code>Candidate:</code> for talk-ratio analysis. {transcript.split(/\s+/).filter(Boolean).length} words.</p>
              <Button variant="ai" size="lg" onClick={analyze} disabled={running || round.status === "Cancelled"}>
                <Icon name="analytics" className={cn("text-[18px]", running && "animate-pulse")} />
                {running ? "Analyzing…" : round.status === "Completed" ? "Re-analyze" : "Analyze Performance"}
              </Button>
            </div>
          </section>

          {ai && ev && (
            <>
              <div className="grid gap-6 md:grid-cols-2">
                <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
                  <p className="meta-label mb-4 flex items-center gap-2"><Icon name="verified_user" className="text-[16px] text-secondary" /> Keyword Extraction</p>
                  <div className="mb-4 flex items-end gap-6">
                    <div><p className="text-xs text-on-surface-variant">Matched Keywords</p><p className="font-headline text-3xl font-extrabold text-primary">{ev.keywords?.matched.length ?? 0}</p></div>
                    <div><p className="text-xs text-on-surface-variant">Missing Concepts</p><p className="font-headline text-3xl font-extrabold text-error">{String(ev.keywords?.missing.length ?? 0).padStart(2, "0")}</p></div>
                  </div>
                  <SkillChips skills={ev.keywords?.matched ?? []} tone="match" max={10} />
                  {!!ev.keywords?.missing.length && <SkillChips skills={ev.keywords.missing} tone="missing" max={8} className="mt-2" />}
                </section>
                <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
                  <div className="mb-4 flex items-center justify-between">
                    <p className="meta-label flex items-center gap-2"><Icon name="psychology" className="text-[16px] text-secondary" /> Sentiment Analysis</p>
                    <span className="rounded-md bg-secondary-fixed px-2 py-0.5 text-[10px] font-bold text-on-secondary-fixed-variant">{Math.round(ai.sentiment.confidence)}% CONFIDENCE</span>
                  </div>
                  <p className="font-headline text-2xl font-extrabold text-primary">{ai.sentiment.label}</p>
                  <p className="mt-2 text-sm text-on-surface-variant">{ai.sentiment.summary}</p>
                  {ev.talk_ratio && (
                    <div className="mt-4">
                      <div className="flex h-2 overflow-hidden rounded-full bg-surface-container-high">
                        <div className="bg-secondary" style={{ width: `${ev.talk_ratio.candidate}%` }} />
                      </div>
                      <p className="mt-1 text-xs text-on-surface-variant">Candidate spoke {ev.talk_ratio.candidate}% of words</p>
                    </div>
                  )}
                </section>
              </div>

              <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
                <h2 className="mb-4 font-headline text-lg font-bold text-primary">Executive Summary</h2>
                <p className="leading-relaxed text-on-surface">{ai.feedback.executive_summary}</p>
                <div className="mt-6 grid gap-6 md:grid-cols-2">
                  <div>
                    <p className="meta-label mb-3 text-success">Strengths</p>
                    <ul className="space-y-3">
                      {ai.feedback.strengths.map((s, i) => (
                        <li key={i} className="rounded-lg bg-success-light/50 p-3">
                          <p className="text-sm font-semibold text-on-surface">{s.point}</p>
                          <p className="mt-1 text-xs italic text-on-surface-variant">&ldquo;{s.evidence_from_transcript}&rdquo;</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="meta-label mb-3 text-error">Weaknesses</p>
                    <ul className="space-y-3">
                      {ai.feedback.weaknesses.map((w, i) => (
                        <li key={i} className="rounded-lg bg-error-container/40 p-3">
                          <p className="text-sm font-semibold text-on-surface">{w.point}</p>
                          <p className="mt-1 text-xs italic text-on-surface-variant">&ldquo;{w.evidence_from_transcript}&rdquo;</p>
                          {w.actionable_advice && <p className="mt-1 text-xs text-on-surface">→ {w.actionable_advice}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                {(ai.feedback.detailed_analysis || ai.feedback.star_method_usage) && (
                  <div className="mt-6 rounded-lg bg-surface-container-low p-4">
                    <p className="meta-label mb-2">{ai.feedback.star_method_usage ? "STAR Method Usage" : "Detailed Analysis"}</p>
                    <p className="text-sm leading-relaxed text-on-surface-variant">{ai.feedback.star_method_usage || ai.feedback.detailed_analysis}</p>
                  </div>
                )}
              </section>
            </>
          )}

          {round.status !== "Completed" && round.status !== "Cancelled" && (
            <details className="rounded-xl bg-surface-container-low p-6">
              <summary className="cursor-pointer font-headline font-bold text-primary">No transcript? Record a score manually</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-[160px_1fr_auto] sm:items-end">
                <Field label="Score (0–10)" htmlFor="ms"><Input id="ms" type="number" min={0} max={10} step={0.1} value={manualScore} onChange={(e) => setManualScore(e.target.value)} /></Field>
                <Field label="Notes" htmlFor="mn"><Input id="mn" value={manualNotes} onChange={(e) => setManualNotes(e.target.value)} placeholder="Panel summary" /></Field>
                <Button onClick={saveManual} disabled={running}>Save Score</Button>
              </div>
            </details>
          )}
        </div>

        <aside className="space-y-6">
          <section className="relative overflow-hidden rounded-xl bg-primary p-6 text-white shadow-float">
            <p className="meta-label text-on-primary-container">Comprehensive Analysis</p>
            <p className="mt-2 font-headline text-6xl font-extrabold">{combined != null ? (Number(combined) / 10).toFixed(1) : "—"}</p>
            <p className="meta-label text-on-primary-container">Combined Score</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-white/10 p-3">
                <p className="text-[10px] font-bold uppercase text-on-primary-container">Resume ({Math.round(resumeWeight * 100)}%)</p>
                <p className="font-headline text-xl font-extrabold">{matchScore != null ? (Number(matchScore) / 10).toFixed(1) : "—"}</p>
              </div>
              <div className="rounded-lg bg-white/10 p-3">
                <p className="text-[10px] font-bold uppercase text-on-primary-container">Interview ({Math.round((1 - resumeWeight) * 100)}%)</p>
                <p className="font-headline text-xl font-extrabold">{app?.interview_score != null ? Number(app.interview_score).toFixed(1) : "—"}</p>
              </div>
            </div>
            <div className="absolute -right-6 -top-6 h-32 w-32 rounded-full bg-secondary/30 blur-2xl" />
          </section>

          {round.status === "Completed" && (
            <section className={cn("rounded-xl p-6", round.passed ? "bg-tertiary-fixed/60" : "bg-error-container/60")}>
              <p className="meta-label">This round</p>
              <p className="font-headline text-3xl font-extrabold text-primary">{Number(round.score).toFixed(1)}/10</p>
              <p className="text-sm text-on-surface">{round.passed ? `Passed (threshold ${threshold}%) — the next round is unlocked.` : `Below the ${threshold}% promotion threshold.`}</p>
              {ai && <p className="mt-2 text-sm font-bold text-primary">Recommendation: {ai.hire_recommendation}</p>}
            </section>
          )}

          {ai && ev && (
            <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <p className="meta-label mb-1">Correctness</p>
              <div className="flex items-end justify-between">
                <p className="font-headline text-lg font-bold text-primary">Accuracy</p>
                <p className="font-headline text-3xl font-extrabold text-on-tertiary-container">{Math.round(ai.correctness.percentage)}%</p>
              </div>
              <p className="mt-2 text-sm text-on-surface-variant">{ai.correctness.summary}</p>
              <div className="mt-6 space-y-3">
                {Object.entries(ai.scores).filter(([k]) => k !== "overall_score").map(([k, v]) => (
                  <div key={k}>
                    <div className="mb-1 flex justify-between text-xs font-semibold"><span className="text-on-surface-variant">{SCORE_LABELS[k] || k}</span><span className="text-primary">{v}/{scale(ev.mode)}</span></div>
                    <div className="h-1.5 rounded-full bg-surface-container-high"><div className="h-full rounded-full bg-ai-gradient" style={{ width: `${(100 * Number(v)) / scale(ev.mode)}%` }} /></div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!!ai?.insights.length && (
            <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <p className="meta-label mb-4">Match Insights</p>
              <ul className="space-y-4">
                {ai.insights.map((ins, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary-fixed text-on-secondary-fixed-variant"><Icon name={i === 0 ? "bolt" : i === 1 ? "diversity_3" : "insights"} className="text-[16px]" /></span>
                    <div><p className="text-sm font-bold text-primary">{ins.title}</p><p className="text-xs text-on-surface-variant">{ins.description}</p></div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
