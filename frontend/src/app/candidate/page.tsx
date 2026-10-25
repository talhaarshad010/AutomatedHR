"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ApplicationCard } from "@/components/ats/application-card";
import { JobCard } from "@/components/ats/job-card";
import { Icon } from "@/components/icon";
import { myApplications, recommendedJobs, type MyApplication, type RecommendedJob } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";

export default function CandidateDashboard() {
  const { me } = useAuth();
  const [apps, setApps] = useState<MyApplication[] | null>(null);
  const [jobs, setJobs] = useState<RecommendedJob[] | null>(null);

  useEffect(() => {
    myApplications().then(setApps).catch((e) => { toast.error(e.message); setApps([]); });
    recommendedJobs(6).then(setJobs).catch(() => setJobs([]));
  }, []);

  const active = (apps ?? []).filter((a) => !["Rejected", "Withdrawn"].includes(a.status));
  const skills = me?.profile?.skills ?? [];

  return (
    <div className="space-y-12">
      <header>
        <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">Candidate Portal</h1>
        <p className="mt-2 text-on-surface-variant">Manage your applications and discover new opportunities tailored to your expertise.</p>
      </header>

      {!me?.profile?.resume_filename && (
        <Link href="/candidate/profile" className="flex items-center gap-4 rounded-xl bg-secondary-fixed/60 p-5 transition hover:bg-secondary-fixed">
          <Icon name="upload_file" className="text-secondary" />
          <p className="text-sm text-on-secondary-fixed"><b>Upload your resume</b> to unlock job matching, one-click applications and the career coach.</p>
        </Link>
      )}

      <section className="space-y-6">
        <div className="flex items-center gap-3">
          <h2 className="font-headline text-2xl font-bold text-primary">My Applications</h2>
          <span className="rounded-md bg-primary-fixed px-2 py-0.5 text-xs font-bold text-on-primary-fixed-variant">{active.length} Active</span>
        </div>
        {!apps ? (
          <div className="skeleton h-40 w-full" />
        ) : apps.length ? (
          <div className="grid gap-6 lg:grid-cols-2">{apps.slice(0, 4).map((a) => <ApplicationCard key={a.id} app={a} />)}</div>
        ) : (
          <div className="rounded-xl bg-surface-container-lowest p-10 text-center shadow-ambient">
            <p className="font-headline font-bold text-primary">No applications yet</p>
            <Link href="/candidate/jobs" className="mt-2 inline-block text-sm font-bold text-secondary hover:underline">Browse open roles →</Link>
          </div>
        )}
        {apps && apps.length > 4 && <Link href="/candidate/applications" className="text-sm font-bold text-secondary hover:underline">See all {apps.length} applications →</Link>}
      </section>

      <section className="space-y-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-headline text-2xl font-bold text-primary">Jobs for You</h2>
            <p className="text-sm text-on-surface-variant">{skills.length ? `Based on your skills: ${skills.slice(0, 4).join(", ")}` : "Ranked by AI skill match with your profile"}</p>
          </div>
          <Link href="/candidate/jobs" className="text-sm font-bold text-secondary hover:underline">View All Jobs</Link>
        </div>
        {!jobs ? (
          <div className="grid gap-6 md:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-52" />)}</div>
        ) : jobs.length ? (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">{jobs.map((j) => <JobCard key={j.id} job={j} />)}</div>
        ) : (
          <p className="text-sm text-on-surface-variant">No new openings right now — check back soon.</p>
        )}
      </section>
    </div>
  );
}
