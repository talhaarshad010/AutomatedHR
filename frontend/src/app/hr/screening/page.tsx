"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import { toast } from "sonner";
import { ScoreBar, ScorePill } from "@/components/ats/score";
import { SkillChips } from "@/components/ats/skill-chips";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { extractResumeText, listJobs, runBatchScreening, type BatchResult, type Job } from "@/lib/api/ats";
import { cn } from "@/lib/utils";

function jobToText(job: Job) {
  return [job.title, "Responsibilities:", job.description, "Requirements:", ...job.requirements,
    job.min_years ? `${job.min_years}+ years of experience` : "", job.degree ? `${job.degree} degree required` : "",
    job.skills.length ? `Skills: ${job.skills.join(", ")}` : ""].filter(Boolean).join("\n");
}

export default function BulkScreeningPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jd, setJd] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<BatchResult[]>([]);
  const [errors, setErrors] = useState<{ filename: string; message: string }[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    listJobs({ status: "Published" }).then(setJobs).catch(() => setJobs([]));
    return () => ws.current?.close();
  }, []);

  const onDrop = useCallback((accepted: File[]) => setFiles((prev) => [...prev, ...accepted].slice(0, 30)), []);
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"], "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"], "text/plain": [".txt"] },
    maxSize: 10 * 1024 * 1024,
  });

  const run = async () => {
    if (jd.trim().length < 30) return toast.error("Paste a job description (or pick a published job).");
    if (!files.length) return toast.error("Add at least one resume.");
    setRunning(true);
    setResults([]);
    setErrors([]);
    setProgress(2);
    try {
      const resumes: { id: string; filename: string; text: string }[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setMessage(`Extracting text ${i + 1} of ${files.length}: ${file.name}`);
        try {
          const { text } = await extractResumeText(file);
          resumes.push({ id: `${i}-${file.name}`, filename: file.name, text });
        } catch (err) {
          setErrors((e) => [...e, { filename: file.name, message: (err as Error).message }]);
        }
      }
      if (!resumes.length) throw new Error("No readable resumes.");
      ws.current = await runBatchScreening(jd, resumes, (msg) => {
        if (msg.type === "progress") { setProgress(msg.progress); setMessage(msg.message); }
        else if (msg.type === "result_update") setResults((r) => [...r, msg.result].sort((a, b) => b.final_score - a.final_score));
        else if (msg.type === "result_error") setErrors((e) => [...e, { filename: msg.filename, message: msg.message }]);
        else if (msg.type === "complete") { setProgress(100); setMessage(msg.message); setRunning(false); }
        else if (msg.type === "error") { toast.error(msg.message); setRunning(false); }
      });
    } catch (err) {
      toast.error((err as Error).message);
      setRunning(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Bulk Screening" description="Score external CVs against a job description in one batch — results stream in live. Nothing is saved to the talent pool." />

      <div className="grid gap-8 lg:grid-cols-2">
        <section className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
          <h2 className="font-headline text-lg font-bold text-primary">1 · Job Description</h2>
          {!!jobs.length && (
            <Select onValueChange={(id) => { const j = jobs.find((x) => x.id === id); if (j) setJd(jobToText(j)); }}>
              <SelectTrigger><SelectValue placeholder="Load from a published job…" /></SelectTrigger>
              <SelectContent>{jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title} · {j.req_code}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Field label="JD text"><Textarea value={jd} onChange={(e) => setJd(e.target.value)} className="min-h-[240px]" placeholder="Paste the job description, responsibilities and requirements…" /></Field>
        </section>

        <section className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
          <h2 className="font-headline text-lg font-bold text-primary">2 · Resumes</h2>
          <div {...getRootProps()} className={cn("flex h-40 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition", isDragActive ? "border-secondary bg-secondary-fixed/40" : "border-outline-variant/40 hover:bg-surface-container-low")}>
            <input {...getInputProps()} />
            <Icon name="upload_file" className="text-3xl text-secondary" />
            <p className="mt-2 font-headline font-bold text-on-surface">Drop up to 30 CVs</p>
            <p className="text-xs text-on-surface-variant">PDF, DOCX or TXT · 10MB each</p>
          </div>
          <ul className="max-h-40 space-y-1 overflow-y-auto">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between rounded-lg bg-surface-container-low px-3 py-2 text-sm">
                <span className="truncate">{f.name}</span>
                <button onClick={() => setFiles(files.filter((_, j) => j !== i))} disabled={running} aria-label={`Remove ${f.name}`} className="text-outline hover:text-error"><Icon name="close" className="text-[16px]" /></button>
              </li>
            ))}
          </ul>
          <Button variant="ai" size="lg" className="w-full" onClick={run} disabled={running}>
            <Icon name="bolt" className="text-[18px]" /> {running ? "Screening…" : `Screen ${files.length || ""} Candidates`}
          </Button>
        </section>
      </div>

      {(running || progress > 0) && (
        <div className="rounded-xl bg-surface-container-lowest p-5 shadow-ambient">
          <div className="mb-2 flex justify-between text-sm"><span className="font-semibold text-on-surface">{message}</span><span className="font-bold text-primary">{progress}%</span></div>
          <div className="h-2 rounded-full bg-surface-container-high"><div className="h-full rounded-full bg-ai-gradient transition-all" style={{ width: `${progress}%` }} /></div>
        </div>
      )}

      {!!results.length && (
        <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">
          <h2 className="px-6 pt-6 font-headline text-xl font-extrabold text-primary">Leaderboard</h2>
          <ul className="mt-4">
            {results.map((r, i) => (
              <li key={r.id}>
                <button onClick={() => setExpanded(expanded === r.id ? null : r.id)} className="flex w-full items-center gap-4 px-6 py-4 text-left transition hover:bg-surface-container-low">
                  <span className="w-6 font-headline font-bold text-outline">{i + 1}</span>
                  <span className="flex-1 truncate font-semibold text-primary">{r.filename}</span>
                  {r.knockout.failed && <span className="text-xs font-semibold text-error">Knockout</span>}
                  <ScorePill value={r.final_score} />
                  <Icon name={expanded === r.id ? "expand_less" : "expand_more"} className="text-outline" />
                </button>
                {expanded === r.id && (
                  <div className="grid gap-6 bg-surface-container-low px-6 py-5 md:grid-cols-2">
                    <div className="space-y-4">
                      <ScoreBar label="Skills" value={r.breakdown.skills?.score} weight={r.breakdown.skills?.weight} />
                      <ScoreBar label="Experience Context" value={r.breakdown.experience_context?.score} weight={r.breakdown.experience_context?.weight} />
                      <ScoreBar label="Years" value={r.breakdown.years_experience?.score} weight={r.breakdown.years_experience?.weight} />
                      <ScoreBar label="Education" value={r.breakdown.education?.score} weight={r.breakdown.education?.weight} />
                    </div>
                    <div className="space-y-3">
                      <p className="text-sm text-on-surface-variant">{r.explanation}</p>
                      <p className="meta-label">Matched</p><SkillChips skills={r.breakdown.skills?.matched ?? []} tone="match" />
                      <p className="meta-label">Missing</p><SkillChips skills={r.breakdown.skills?.missing ?? []} tone="missing" />
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!errors.length && (
        <div className="rounded-xl bg-error-container/40 p-5 text-sm text-on-error-container">
          <p className="mb-2 font-bold">Skipped files</p>
          <ul className="list-inside list-disc">{errors.map((e, i) => <li key={i}>{e.filename}: {e.message}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
