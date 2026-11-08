"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { analyzeDraft, createJob, publishJob, updateJob, type CustomQuestion, type DraftAnalysis, type Job, type JobWeights } from "@/lib/api/ats";
import { SkillChips } from "./skill-chips";
import { TagInput } from "./tag-input";

type Draft = {
  title: string; department: string; location: string; work_mode: Job["work_mode"]; employment_type: string;
  salary_min: string; salary_max: string; description: string; requirements: string; skills: string[];
  min_years: string; degree: string; custom_questions: CustomQuestion[];
  custom_weights: boolean; weights: JobWeights;
};

const DEFAULT_WEIGHTS: JobWeights = { skills: 30, experience_context: 50, years: 10, education: 10 };
const WEIGHT_FIELDS: { key: keyof JobWeights; label: string }[] = [
  { key: "skills", label: "Skills" },
  { key: "experience_context", label: "Experience" },
  { key: "years", label: "Years of experience" },
  { key: "education", label: "Education" },
];

function normaliseWeights(w: JobWeights): JobWeights {
  const total = w.skills + w.experience_context + w.years + w.education || 1;
  return { skills: w.skills / total, experience_context: w.experience_context / total, years: w.years / total, education: w.education / total };
}

function fromJob(job?: Job): Draft {
  return {
    title: job?.title ?? "", department: job?.department ?? "", location: job?.location ?? "",
    work_mode: job?.work_mode ?? "Onsite", employment_type: job?.employment_type ?? "Full-Time",
    salary_min: job?.salary_min ? String(job.salary_min) : "", salary_max: job?.salary_max ? String(job.salary_max) : "",
    description: job?.description ?? "", requirements: (job?.requirements ?? []).join("\n"), skills: job?.skills ?? [],
    min_years: job ? String(job.min_years) : "0", degree: job?.degree ?? "none", custom_questions: job?.custom_questions ?? [],
    custom_weights: !!job?.scoring_weights,
    weights: job?.scoring_weights
      ? {
          skills: Math.round(job.scoring_weights.skills * 100),
          experience_context: Math.round(job.scoring_weights.experience_context * 100),
          years: Math.round(job.scoring_weights.years * 100),
          education: Math.round(job.scoring_weights.education * 100),
        }
      : DEFAULT_WEIGHTS,
  };
}

function toPayload(d: Draft) {
  return {
    title: d.title.trim(),
    department: d.department.trim() || null,
    location: d.location.trim() || null,
    work_mode: d.work_mode,
    employment_type: d.employment_type,
    salary_min: d.salary_min ? Number(d.salary_min) : null,
    salary_max: d.salary_max ? Number(d.salary_max) : null,
    description: d.description,
    requirements: d.requirements.split("\n").map((s) => s.trim()).filter(Boolean),
    skills: d.skills,
    min_years: Number(d.min_years || 0),
    degree: d.degree === "none" ? null : d.degree,
    custom_questions: d.custom_questions.filter((q) => q.question.trim().length >= 3),
    scoring_weights: d.custom_weights ? normaliseWeights(d.weights) : null,
  };
}

export function JobEditor({ job }: { job?: Job }) {
  const router = useRouter();
  const [d, setD] = useState<Draft>(fromJob(job));
  const [analysis, setAnalysis] = useState<DraftAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState<"draft" | "publish" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }));

  // Debounced live analysis for the "Posting Quality" panel
  useEffect(() => {
    if (!d.title && !d.description) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setAnalyzing(true);
      try {
        const p = toPayload(d);
        setAnalysis(await analyzeDraft({ title: p.title, description: p.description, requirements: p.requirements, skills: p.skills, min_years: p.min_years, degree: p.degree }));
      } catch {
        /* analysis is advisory — ignore failures */
      } finally {
        setAnalyzing(false);
      }
    }, 900);
    return () => clearTimeout(timer.current);
  }, [d]);

  const save = async (publish: boolean) => {
    const payload = toPayload(d);
    if (payload.title.length < 2) return toast.error("Give the position a title.");
    if (publish && !payload.description && !payload.skills.length) return toast.error("Add a description or skills before publishing.");
    if (d.custom_weights && Object.values(d.weights).every((v) => v === 0)) return toast.error("At least one scoring weight must be above zero.");
    setSaving(publish ? "publish" : "draft");
    try {
      let saved: Job;
      if (job) {
        saved = await updateJob(job.id, payload);
        if (publish && saved.status !== "Published") saved = await publishJob(job.id);
      } else {
        saved = await createJob({ ...payload, publish });
      }
      toast.success(publish ? `${saved.req_code} published — candidates can apply now` : "Draft saved");
      router.push(`/hr/jobs/${saved.id}`);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(null);
    }
  };

  const addQuestion = () => set("custom_questions", [...d.custom_questions, { id: `q${Date.now().toString(36)}`, question: "", required: false }]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="meta-label text-secondary">Jobs / {job ? `Edit ${job.req_code}` : "New"}</p>
          <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">{job ? job.title : "Post a New Job"}</h1>
        </div>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={() => save(false)} disabled={!!saving}>{saving === "draft" ? "Saving…" : job?.status === "Published" ? "Save Changes" : "Save as Draft"}</Button>
          {job?.status !== "Published" && (
            <Button onClick={() => save(true)} disabled={!!saving}>{saving === "publish" ? "Publishing…" : "Publish Job"}</Button>
          )}
        </div>
      </div>

      <div className="grid gap-8 xl:grid-cols-[1fr_360px]">
        <div className="space-y-8">
          <section className="space-y-5 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h2 className="font-headline text-lg font-bold text-primary">Job Details</h2>
            <Field label="Job title" htmlFor="title"><Input id="title" value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Senior Data Engineer" className="h-12 text-base font-semibold" /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Department" htmlFor="dept"><Input id="dept" value={d.department} onChange={(e) => set("department", e.target.value)} placeholder="Engineering" /></Field>
              <Field label="Location" htmlFor="loc"><Input id="loc" value={d.location} onChange={(e) => set("location", e.target.value)} placeholder="Lahore, PK" /></Field>
              <Field label="Work mode">
                <Select value={d.work_mode} onValueChange={(v) => set("work_mode", v as Job["work_mode"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{["Onsite", "Hybrid", "Remote"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Employment type">
                <Select value={d.employment_type} onValueChange={(v) => set("employment_type", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{["Full-Time", "Part-Time", "Contract", "Internship"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Salary min (PKR / month)" htmlFor="smin"><Input id="smin" type="number" min={0} value={d.salary_min} onChange={(e) => set("salary_min", e.target.value)} /></Field>
              <Field label="Salary max (PKR / month)" htmlFor="smax"><Input id="smax" type="number" min={0} value={d.salary_max} onChange={(e) => set("salary_max", e.target.value)} /></Field>
            </div>
          </section>

          <section className="space-y-5 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h2 className="font-headline text-lg font-bold text-primary">Description</h2>
            <Field label="Role and responsibilities" htmlFor="desc" hint="Candidates' experience is matched against this, so be specific about day-to-day work.">
              <Textarea id="desc" value={d.description} onChange={(e) => set("description", e.target.value)} placeholder="Describe the role and day-to-day responsibilities…" className="min-h-[220px]" />
            </Field>
            <Field label="Requirements (one per line)" htmlFor="reqs">
              <Textarea id="reqs" value={d.requirements} onChange={(e) => set("requirements", e.target.value)} placeholder={"Experience shipping production systems\nStrong SQL"} />
            </Field>
          </section>

          <section className="space-y-5 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h2 className="font-headline text-lg font-bold text-primary">Required Skills</h2>
            <TagInput value={d.skills} onChange={(v) => set("skills", v)} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Minimum years of experience" htmlFor="years"><Input id="years" type="number" min={0} max={50} value={d.min_years} onChange={(e) => set("min_years", e.target.value)} /></Field>
              <Field label="Degree requirement">
                <Select value={d.degree} onValueChange={(v) => set("degree", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not required</SelectItem>
                    {["High School", "Bachelor", "Master", "PhD"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </section>

          <section className="space-y-5 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-headline text-lg font-bold text-primary">Scoring Weights</h2>
                <p className="text-sm text-on-surface-variant">Decide how much each section counts when candidates are ranked for this job.</p>
              </div>
              <label className="flex shrink-0 items-center gap-2 text-sm font-semibold text-on-surface">
                <input type="checkbox" checked={d.custom_weights} onChange={(e) => set("custom_weights", e.target.checked)} className="h-4 w-4 accent-secondary" />
                Set for this job
              </label>
            </div>
            {d.custom_weights ? (
              <div className="grid gap-5 sm:grid-cols-2">
                {WEIGHT_FIELDS.map(({ key, label }) => {
                  const total = Object.values(d.weights).reduce((a, b) => a + b, 0) || 1;
                  return (
                    <div key={key} className="space-y-1.5">
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-semibold text-on-surface">{label}</span>
                        <span className="font-headline text-lg font-extrabold text-secondary">{Math.round((d.weights[key] / total) * 100)}%</span>
                      </div>
                      <input
                        type="range" min={0} max={100} value={d.weights[key]} aria-label={`${label} weight`}
                        onChange={(e) => set("weights", { ...d.weights, [key]: Number(e.target.value) })}
                        className="h-2 w-full cursor-pointer accent-secondary"
                      />
                    </div>
                  );
                })}
                <p className="text-xs text-on-surface-variant sm:col-span-2">Percentages always add up to 100%. Existing applicants are re-scored when you save.</p>
              </div>
            ) : (
              <p className="rounded-lg bg-surface-container-low p-3 text-sm text-on-surface-variant">Using the default weights from Settings.</p>
            )}
          </section>

          <section className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-lg font-bold text-primary">Screening Questions</h2>
              <Button type="button" size="sm" variant="secondary" onClick={addQuestion}><Icon name="add" className="text-[16px]" /> Add question</Button>
            </div>
            {!d.custom_questions.length && <p className="text-sm text-on-surface-variant">Optional questions candidates answer when applying.</p>}
            {d.custom_questions.map((q, i) => (
              <div key={q.id} className="flex flex-col gap-3 rounded-lg bg-surface-container-low p-3 sm:flex-row sm:items-center">
                <Input value={q.question} onChange={(e) => set("custom_questions", d.custom_questions.map((x, j) => j === i ? { ...x, question: e.target.value } : x))} placeholder="e.g. What is your notice period?" className="flex-1 bg-surface-container-lowest" />
                <label className="flex items-center gap-2 text-sm text-on-surface-variant">
                  <input type="checkbox" checked={q.required} onChange={(e) => set("custom_questions", d.custom_questions.map((x, j) => j === i ? { ...x, required: e.target.checked } : x))} className="accent-secondary" />
                  Required
                </label>
                <button type="button" onClick={() => set("custom_questions", d.custom_questions.filter((_, j) => j !== i))} className="text-outline hover:text-error" aria-label="Remove question">
                  <Icon name="delete" />
                </button>
              </div>
            ))}
          </section>
        </div>

        <aside className="space-y-6 xl:sticky xl:top-24 xl:self-start">
          <div className="relative overflow-hidden rounded-xl bg-primary p-6 text-white shadow-float">
            <p className="meta-label text-on-primary-container">Posting Quality</p>
            <div className="mt-2 flex items-end gap-3">
              <span className="font-headline text-6xl font-extrabold">{analysis ? `${analysis.quality_score}%` : "—"}</span>
              {analyzing && <span className="mb-3 h-2 w-2 animate-pulse rounded-full bg-tertiary-fixed" />}
            </div>
            <p className="mt-2 text-sm text-on-primary-container">
              {analysis ? (analysis.quality_score >= 80 ? "Great: this posting has everything needed to rank candidates well." : "Add the details suggested below to improve candidate ranking.") : "Start typing to see how complete your posting is."}
            </p>
            <div className="absolute -bottom-6 -right-6 h-32 w-32 rounded-full bg-secondary/30 blur-2xl" />
          </div>
          {analysis && (
            <div className="space-y-5 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <div>
                <p className="meta-label mb-2">Skills candidates are matched on</p>
                <SkillChips skills={analysis.skills} tone="ai" max={14} />
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-surface-container-low p-3"><p className="meta-label text-[9px]">Experience filter</p><p className="font-bold text-primary">{analysis.minimum_years_experience ? `${analysis.minimum_years_experience}+ yrs` : "None"}</p></div>
                <div className="rounded-lg bg-surface-container-low p-3"><p className="meta-label text-[9px]">Degree filter</p><p className="font-bold text-primary">{analysis.mandatory_degree || "None"}</p></div>
              </div>
              {!!analysis.suggestions.length && (
                <ul className="space-y-2">
                  {analysis.suggestions.map((s) => (
                    <li key={s} className="flex gap-2 text-sm text-on-surface-variant"><Icon name="lightbulb" className="text-[18px] text-warning" />{s}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
