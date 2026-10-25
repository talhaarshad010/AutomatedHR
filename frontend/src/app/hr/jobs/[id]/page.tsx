"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { JobEditor } from "@/components/ats/job-editor";
import { RankedTable } from "@/components/ats/ranked-table";
import { Icon } from "@/components/icon";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getJob, type Job } from "@/lib/api/ats";

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);

  useEffect(() => {
    getJob(id).then(setJob).catch((e) => toast.error(e.message));
  }, [id]);

  if (!job) return <div className="skeleton h-96 w-full" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/hr/jobs" className="inline-flex items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-primary">
          <Icon name="arrow_back" className="text-[18px]" /> Job Postings
        </Link>
        <StatusBadge status={job.status} />
      </div>
      <Tabs defaultValue={job.status === "Draft" ? "edit" : "candidates"}>
        <TabsList>
          <TabsTrigger value="candidates">Candidates ({job.applicant_count ?? 0})</TabsTrigger>
          <TabsTrigger value="edit">Posting</TabsTrigger>
        </TabsList>
        <TabsContent value="candidates" className="pt-4">
          <RankedTable fixedJobId={job.id} pageSize={15} title={`${job.title} · ${job.req_code}`} />
        </TabsContent>
        <TabsContent value="edit" className="pt-4">
          <JobEditor job={job} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
