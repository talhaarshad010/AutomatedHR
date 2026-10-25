import Link from "next/link";
import { Icon } from "@/components/icon";
import type { Job, RecommendedJob } from "@/lib/api/ats";
import { salaryRange } from "@/lib/format";
import { cn } from "@/lib/utils";

export function JobCard({ job, compact }: { job: Job | RecommendedJob; compact?: boolean }) {
  const match = "match_percentage" in job ? job.match_percentage : null;
  const applied = job.my_application;
  return (
    <article className={cn("card-hover flex flex-col rounded-xl bg-surface-container-lowest p-6 shadow-ambient", compact && "p-5")}>
      <div className="mb-3 flex items-center justify-between gap-2">
        {match != null ? (
          <span className="flex items-center gap-1 rounded-md bg-tertiary-fixed px-2 py-1 text-xs font-extrabold text-on-tertiary-fixed-variant">
            <Icon name="bolt" className="text-[14px]" /> {Math.round(match)}% Match
          </span>
        ) : <span className="meta-label">{job.req_code}</span>}
        <span className="text-xs font-semibold text-outline">{job.work_mode}</span>
      </div>
      <h3 className="font-headline text-lg font-bold text-primary">{job.title}</h3>
      <p className="text-sm text-on-surface-variant">{[job.department, job.location].filter(Boolean).join(" • ")}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {job.skills.slice(0, 3).map((s) => <span key={s} className="rounded-md bg-surface-container-high px-2 py-0.5 text-[11px] font-semibold text-on-surface-variant">{s}</span>)}
      </div>
      <div className="mt-auto flex items-center justify-between pt-5">
        <span className="text-sm font-bold text-primary">{salaryRange(job.salary_min, job.salary_max) || "Competitive"}</span>
        {applied ? (
          <span className="text-xs font-bold text-secondary">Applied ✓</span>
        ) : (
          <Link href={`/candidate/jobs/${job.id}`} className="rounded-full bg-ai-gradient px-4 py-1.5 text-xs font-bold text-white transition hover:brightness-110">Quick Apply</Link>
        )}
      </div>
    </article>
  );
}
