"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { SkillChips } from "@/components/ats/skill-chips";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { applyToJob, getJob, type Job } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";
import { salaryRange } from "@/lib/format";

export default function JobApplyPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [useProfile, setUseProfile] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getJob(id).then(setJob).catch((e) => toast.error(e.message));
  }, [id]);

  const hasProfileResume = !!me?.profile?.resume_filename;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job) return;
    const missing = job.custom_questions.find((q) => q.required && !answers[q.id]?.trim());
    if (missing) return toast.error(`Please answer: ${missing.question}`);
    if (!(useProfile && hasProfileResume) && !file) return toast.error("Attach a resume.");
    setSubmitting(true);
    try {
      const app = await applyToJob(job.id, answers, useProfile && hasProfileResume ? null : file);
      toast.success("Application submitted — AI screening has started.");
      router.push(`/candidate/applications/${app.id}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!job) return <div className="skeleton h-96 w-full" />;

  return (
    <div className="space-y-8">
      <Link href="/candidate/jobs" className="inline-flex items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-primary">
        <Icon name="arrow_back" className="text-[18px]" /> Open Roles
      </Link>
      <div className="grid gap-8 xl:grid-cols-[1fr_400px]">
        <article className="space-y-6 rounded-xl bg-surface-container-lowest p-8 shadow-ambient">
          <div>
            <p className="meta-label">{job.req_code} · {job.employment_type}</p>
            <h1 className="mt-1 font-headline text-4xl font-extrabold tracking-tight text-primary">{job.title}</h1>
            <p className="mt-2 text-on-surface-variant">{[job.department, job.location, job.work_mode].filter(Boolean).join(" • ")}{salaryRange(job.salary_min, job.salary_max) && ` • ${salaryRange(job.salary_min, job.salary_max)}`}</p>
          </div>
          <div>
            <p className="meta-label mb-2">Mandatory Competencies</p>
            <SkillChips skills={job.skills} tone="ai" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-surface-container-low p-4"><p className="meta-label">Experience</p><p className="font-bold text-primary">{job.min_years ? `${job.min_years}+ years` : "Open to all levels"}</p></div>
            <div className="rounded-lg bg-surface-container-low p-4"><p className="meta-label">Education</p><p className="font-bold text-primary">{job.degree || "Not required"}</p></div>
          </div>
          <div>
            <h2 className="mb-2 font-headline text-lg font-bold text-primary">About the role</h2>
            <p className="whitespace-pre-line leading-relaxed text-on-surface">{job.description}</p>
          </div>
          {!!job.requirements.length && (
            <div>
              <h2 className="mb-2 font-headline text-lg font-bold text-primary">Requirements</h2>
              <ul className="list-inside list-disc space-y-1 text-on-surface">{job.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
        </article>

        <aside className="xl:sticky xl:top-24 xl:self-start">
          {job.my_application ? (
            <div className="rounded-xl bg-tertiary-fixed/60 p-6">
              <p className="font-headline text-lg font-bold text-primary">You&apos;ve applied</p>
              <p className="text-sm text-on-surface">Track progress on your application.</p>
              <Link href={`/candidate/applications/${job.my_application.id}`}><Button className="mt-4 w-full">View Application</Button></Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <h2 className="font-headline text-xl font-bold text-primary">Apply</h2>
              <div className="space-y-2">
                <p className="meta-label">Resume</p>
                {hasProfileResume && (
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-surface-container-low p-3 text-sm">
                    <input type="radio" checked={useProfile} onChange={() => setUseProfile(true)} className="accent-secondary" />
                    <Icon name="description" className="text-[18px] text-secondary" />
                    <span className="truncate">Use {me?.profile?.resume_filename}</span>
                  </label>
                )}
                <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-surface-container-low p-3 text-sm">
                  {hasProfileResume && <input type="radio" checked={!useProfile} onChange={() => setUseProfile(false)} className="accent-secondary" />}
                  <Icon name="upload_file" className="text-[18px] text-secondary" />
                  <input type="file" accept=".pdf,.docx" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setUseProfile(false); }} className="w-full text-xs file:mr-3 file:rounded-full file:border-0 file:bg-secondary file:px-3 file:py-1 file:text-xs file:font-bold file:text-white" />
                </label>
              </div>
              {job.custom_questions.map((q) => (
                <Field key={q.id} label={`${q.question}${q.required ? " *" : ""}`} htmlFor={q.id}>
                  <Textarea id={q.id} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} className="min-h-[72px]" />
                </Field>
              ))}
              <Button type="submit" size="lg" className="w-full" disabled={submitting}>{submitting ? "Submitting…" : "Submit Application"}</Button>
              <p className="text-xs text-on-surface-variant">Your name and location are masked before AI scoring to reduce bias.</p>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
