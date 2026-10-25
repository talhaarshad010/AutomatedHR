"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { SkillChips } from "@/components/ats/skill-chips";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { closeJob, deleteJob, listJobs, publishJob, type Job, type JobStatus } from "@/lib/api/ats";
import { fmtDate, salaryRange } from "@/lib/format";

export default function JobsPage() {
  const [tab, setTab] = useState<"all" | JobStatus>("all");
  const [jobs, setJobs] = useState<Job[] | null>(null);

  const load = useCallback(async () => {
    try {
      setJobs(await listJobs(tab === "all" ? {} : { status: tab }));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast.success(msg);
      load();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Job Postings" description="Requisitions, their AI-parsed requirements and live applicant pipelines.">
        <Link href="/hr/jobs/new"><Button><Icon name="add" className="text-[18px]" /> New Requisition</Button></Link>
      </PageHeader>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="Published">Published</TabsTrigger>
          <TabsTrigger value="Draft">Drafts</TabsTrigger>
          <TabsTrigger value="Closed">Closed</TabsTrigger>
        </TabsList>
      </Tabs>

      {!jobs ? (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-56" />)}</div>
      ) : !jobs.length ? (
        <div className="rounded-xl bg-surface-container-lowest p-16 text-center shadow-ambient">
          <Icon name="work" className="mb-2 text-4xl text-outline" />
          <p className="font-headline font-bold text-primary">No postings here yet</p>
          <Link href="/hr/jobs/new" className="mt-2 inline-block text-sm font-bold text-secondary hover:underline">Create your first requisition</Link>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {jobs.map((job) => (
            <article key={job.id} className="card-hover flex flex-col rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <div className="mb-3 flex items-center justify-between">
                <span className="meta-label">{job.req_code}</span>
                <StatusBadge status={job.status} />
              </div>
              <Link href={`/hr/jobs/${job.id}`} className="font-headline text-xl font-bold text-primary hover:text-secondary">{job.title}</Link>
              <p className="mt-1 text-sm text-on-surface-variant">
                {[job.department, job.location, job.work_mode].filter(Boolean).join(" · ")}
                {salaryRange(job.salary_min, job.salary_max) && ` · ${salaryRange(job.salary_min, job.salary_max)}`}
              </p>
              <SkillChips skills={job.skills} max={5} className="mt-4" />
              <div className="mt-auto flex items-center justify-between pt-6">
                <div>
                  <p className="font-headline text-2xl font-extrabold text-primary">{job.applicant_count ?? 0}</p>
                  <p className="text-xs text-on-surface-variant">{job.active_applicant_count ?? 0} active · {job.published_at ? `since ${fmtDate(job.published_at)}` : "not published"}</p>
                </div>
                <div className="flex gap-2">
                  {job.status === "Draft" && <Button size="sm" onClick={() => run(() => publishJob(job.id), `${job.req_code} published`)}>Publish</Button>}
                  {job.status === "Published" && <Button size="sm" variant="secondary" onClick={() => run(() => closeJob(job.id), `${job.req_code} closed`)}>Close</Button>}
                  {job.status === "Draft" && !job.applicant_count && (
                    <Button size="icon" variant="ghost" onClick={() => confirm(`Delete draft "${job.title}"?`) && run(() => deleteJob(job.id), "Draft deleted")} aria-label="Delete draft">
                      <Icon name="delete" />
                    </Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
