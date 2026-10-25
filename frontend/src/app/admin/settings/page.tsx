"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  getEngineStatus, getLogs, getSettings, retrainModel, saveSettings, warmupEngine,
  type ActivityEntry, type EngineStatus, type SystemSettings,
} from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const WEIGHT_LABELS: { key: keyof SystemSettings["weights"]; label: string; hint: string }[] = [
  { key: "skills", label: "Skill Match", hint: "ESCO taxonomy + semantic skill overlap" },
  { key: "experience_context", label: "Experience Context", hint: "Sentence-BERT similarity of experience vs. responsibilities" },
  { key: "years", label: "Years of Experience", hint: "Against the posting's minimum" },
  { key: "education", label: "Education", hint: "Degree requirement (with experience substitution)" },
];

function Slider({ value, onChange, min = 0, max = 100, step = 1, disabled }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; disabled?: boolean;
}) {
  return (
    <input
      type="range" min={min} max={max} step={step} value={value} disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-2 w-full cursor-pointer appearance-none rounded-full bg-surface-container-high accent-secondary disabled:cursor-not-allowed"
    />
  );
}

export default function ModelSettingsPage() {
  const { me } = useAuth();
  const canEdit = me?.role === "hr_admin";
  const [saved, setSaved] = useState<SystemSettings | null>(null);
  const [draft, setDraft] = useState<SystemSettings | null>(null);
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [logs, setLogs] = useState<ActivityEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, e, l] = await Promise.all([getSettings(), getEngineStatus(), getLogs({ limit: 25 })]);
      setSaved(s);
      setDraft(s);
      setStatus(e);
      setLogs(l);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const weightTotal = draft ? Object.values(draft.weights).reduce((a, b) => a + b, 0) : 1;

  if (!draft || !saved) return <div className="skeleton h-[600px] w-full" />;

  const setWeight = (key: keyof SystemSettings["weights"], pct: number) =>
    setDraft({ ...draft, weights: { ...draft.weights, [key]: pct / 100 } });

  const publish = async () => {
    setBusy("publish");
    try {
      const next = await saveSettings({
        weights: draft.weights, resume_weight: draft.resume_weight,
        promotion_threshold: draft.promotion_threshold, auto_email: draft.auto_email,
      });
      setSaved(next);
      setDraft(next);
      toast.success("Model configuration published. Use Refresh Engine on a job to re-score existing candidates.");
      setLogs(await getLogs({ limit: 25 }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const retrain = async () => {
    setBusy("retrain");
    try {
      const r = await retrainModel();
      if (r.status === "updated") toast.success(`${r.message} New version ${r.model_version}.`);
      else toast.info(r.message);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const warmup = async () => {
    setBusy("warmup");
    try {
      await warmupEngine();
      toast.success("Loading models in the background — engine status updates in a few seconds.");
      setTimeout(() => getEngineStatus().then(setStatus).catch(() => undefined), 8000);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="meta-label text-secondary">Nexus Intelligence</p>
          <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">Model Configuration</h1>
          {!canEdit && <p className="mt-1 text-sm text-on-surface-variant">Read-only — only HR Admins can publish changes.</p>}
        </div>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={() => setDraft(saved)} disabled={!dirty || !canEdit}>Discard Changes</Button>
          <Button onClick={publish} disabled={!dirty || !canEdit || busy === "publish"}>
            {busy === "publish" ? "Publishing…" : `Publish Model ${saved.model_version}`}
          </Button>
        </div>
      </header>

      <div className="grid gap-8 xl:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          <section className="space-y-8 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <div>
              <h2 className="font-headline text-xl font-bold text-primary">Matching Engine Weights</h2>
              <p className="text-sm text-on-surface-variant">Fine-tune how the AI prioritizes candidate signals.</p>
            </div>
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <p className="font-semibold text-on-surface">Resume Match Intensity</p>
                <p className="font-headline text-2xl font-extrabold text-secondary">{Math.round(draft.resume_weight * 100)}%</p>
              </div>
              <Slider value={Math.round(draft.resume_weight * 100)} onChange={(v) => setDraft({ ...draft, resume_weight: v / 100 })} disabled={!canEdit} />
              <div className="flex justify-between text-xs text-outline"><span>Interview-led</span><span>Default 40%</span><span>Resume-led</span></div>
            </div>
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <p className="font-semibold text-on-surface">Interview Performance Weight</p>
                <p className="font-headline text-2xl font-extrabold text-secondary">{Math.round((1 - draft.resume_weight) * 100)}%</p>
              </div>
              <div className="h-2 rounded-full bg-surface-container-high"><div className="h-full rounded-full bg-ai-gradient" style={{ width: `${(1 - draft.resume_weight) * 100}%` }} /></div>
              <p className="text-xs text-on-surface-variant">Combined score = resume × {Math.round(draft.resume_weight * 100)}% + interview average × {Math.round((1 - draft.resume_weight) * 100)}%</p>
            </div>
          </section>

          <section className="space-y-6 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-headline text-xl font-bold text-primary">Resume Scoring Components</h2>
                <p className="text-sm text-on-surface-variant">Weights for experienced roles (entry-level roles use a skills-first profile). Normalised on publish.</p>
              </div>
              <span className={cn("rounded-md px-2 py-1 text-xs font-bold", Math.abs(weightTotal - 1) < 0.01 ? "bg-tertiary-fixed text-on-tertiary-fixed-variant" : "bg-warning-light text-warning")}>
                Σ {Math.round(weightTotal * 100)}%
              </span>
            </div>
            {WEIGHT_LABELS.map(({ key, label, hint }) => (
              <div key={key} className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <div><p className="font-semibold text-on-surface">{label}</p><p className="text-xs text-on-surface-variant">{hint}</p></div>
                  <p className="font-headline text-xl font-extrabold text-primary">{Math.round(draft.weights[key] * 100)}%</p>
                </div>
                <Slider value={Math.round(draft.weights[key] * 100)} onChange={(v) => setWeight(key, v)} disabled={!canEdit} />
              </div>
            ))}
          </section>

          <section className="space-y-6 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h2 className="font-headline text-xl font-bold text-primary">Workflow Automation</h2>
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <p className="font-semibold text-on-surface">Promotion Threshold</p>
                <p className="font-headline text-2xl font-extrabold text-primary">{draft.promotion_threshold} <span className="text-sm text-outline">/ 100</span></p>
              </div>
              <Slider value={draft.promotion_threshold} onChange={(v) => setDraft({ ...draft, promotion_threshold: v })} disabled={!canEdit} />
              <p className="text-xs text-on-surface-variant">Round score required to unlock the next round (HR → Technical → CEO). A 7.0/10 round equals 70.</p>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-surface-container-low p-4">
              <div>
                <p className="font-semibold text-on-surface">Auto-Email Candidates</p>
                <p className={cn("flex items-center gap-1 text-xs font-semibold", status?.smtp_configured ? "text-success" : "text-warning")}>
                  <Icon name={status?.smtp_configured ? "check_circle" : "warning"} className="text-[14px]" />
                  {status?.smtp_configured ? "SMTP Connected" : "SMTP not configured — emails are logged, not sent"}
                </p>
              </div>
              <button
                role="switch" aria-checked={draft.auto_email} disabled={!canEdit}
                onClick={() => setDraft({ ...draft, auto_email: !draft.auto_email })}
                className={cn("relative h-7 w-12 rounded-full transition-colors disabled:opacity-50", draft.auto_email ? "bg-secondary" : "bg-surface-container-highest")}
              >
                <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", draft.auto_email ? "left-6" : "left-1")} />
              </button>
            </div>
          </section>

          <section className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h2 className="font-headline text-xl font-bold text-primary">Vectorization Logic</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl bg-secondary-fixed/50 p-4 ring-2 ring-secondary">
                <p className="flex items-center gap-2 font-bold text-primary"><Icon name="radio_button_checked" className="text-secondary" /> Sentence-BERT (Neural)</p>
                <p className="mt-1 text-xs text-on-surface-variant">Quantized ONNX contextual embeddings with cosine similarity — 95% of the experience-context score.</p>
              </div>
              <div className="rounded-xl bg-secondary-fixed/30 p-4 ring-1 ring-secondary/40">
                <p className="flex items-center gap-2 font-bold text-on-surface"><Icon name="add_circle" className="text-secondary" /> TF-IDF (Statistical)</p>
                <p className="mt-1 text-xs text-on-surface-variant">Blended in at 5% (hybrid ensemble) so rare tool names aren&apos;t glossed over by the embeddings.</p>
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl bg-primary p-6 text-white shadow-float">
            <p className="meta-label text-on-primary-container">Engine Status</p>
            <p className="mt-1 flex items-center gap-2 font-headline text-2xl font-extrabold">
              <span className={cn("h-2.5 w-2.5 rounded-full", status?.models_loaded.length ? "bg-tertiary-fixed" : "bg-warning-light")} />
              {status?.models_loaded.length ? "Optimal" : "Cold — loads on first use"}
            </p>
            <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-[10px] font-bold uppercase text-on-primary-container">Processing Speed</dt><dd className="font-headline text-lg font-bold">{status?.avg_ms_per_candidate ? `${status.avg_ms_per_candidate}ms` : "—"}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-on-primary-container">Scored (session)</dt><dd className="font-headline text-lg font-bold">{status?.candidates_scored ?? 0}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-on-primary-container">Queue</dt><dd className="font-headline text-lg font-bold">{status?.queue_pending ?? 0}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-on-primary-container">Failures</dt><dd className="font-headline text-lg font-bold">{status?.screening_failed ?? 0}</dd></div>
              <div className="col-span-2"><dt className="text-[10px] font-bold uppercase text-on-primary-container">Interview AI</dt><dd className="font-semibold">{status?.gemini_configured ? `Gemini · ${status.gemini_model}` : "Gemini key missing"}</dd></div>
            </dl>
            <Button variant="secondary" size="sm" className="mt-6 w-full" onClick={warmup} disabled={busy === "warmup"}>
              <Icon name="local_fire_department" className="text-[16px]" /> Warm up models
            </Button>
          </section>

          <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h3 className="font-headline text-lg font-bold text-primary">Active Learning</h3>
            <p className="mt-1 text-sm text-on-surface-variant">{status?.overrides_logged ?? 0} human score overrides logged. Retraining fits new component weights to HR judgement (needs 5+ significant overrides).</p>
            <Button variant="ai" className="mt-4 w-full" onClick={retrain} disabled={!canEdit || busy === "retrain"}>
              <Icon name="model_training" className="text-[18px]" /> {busy === "retrain" ? "Retraining…" : "Retrain from Feedback"}
            </Button>
          </section>

          <section className="rounded-xl bg-inverse-surface p-6 text-inverse-on-surface shadow-ambient">
            <p className="meta-label mb-4 flex items-center gap-2 text-inverse-primary"><Icon name="terminal" className="text-[16px]" /> Intelligence Logs</p>
            <ol className="max-h-[420px] space-y-3 overflow-y-auto font-mono text-xs">
              {logs.length ? logs.map((l) => (
                <li key={l.id}>
                  <span className="text-outline">[{format(parseISO(l.created_at), "HH:mm:ss")}]</span>{" "}
                  <span className="font-bold text-tertiary-fixed-dim">{l.category}</span>{" "}
                  <span>{l.event}</span>
                </li>
              )) : <li className="text-outline">No events yet.</li>}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
