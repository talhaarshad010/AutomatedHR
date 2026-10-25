import Link from "next/link";
import { Icon } from "@/components/icon";
import { StatusBadge } from "@/components/ui/status-badge";
import type { MyApplication } from "@/lib/api/ats";
import { fmtDateTime, timeAgo } from "@/lib/format";
import { PipelineStepper } from "./pipeline";

const ICONS: Record<string, string> = { Engineering: "terminal", Data: "database", "Human Resources": "diversity_3", Design: "palette" };

export function ApplicationCard({ app }: { app: MyApplication }) {
  const next = app.rounds.find((r) => r.status === "Scheduled" && new Date(r.scheduled_at) > new Date());
  return (
    <article className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-container-low text-secondary">
            <Icon name={ICONS[app.job.department || ""] || "work"} />
          </span>
          <div>
            <h3 className="font-headline text-lg font-bold text-primary">{app.job.title}</h3>
            <p className="text-sm text-on-surface-variant">{[app.job.department, app.job.location || app.job.work_mode].filter(Boolean).join(" • ")} • Applied {timeAgo(app.applied_at)}</p>
          </div>
        </div>
        <StatusBadge status={app.status} label={app.stage_label} />
      </div>
      <div className="mt-6"><PipelineStepper status={app.status} /></div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {next ? (
          <p className="flex items-center gap-2 text-sm font-semibold text-secondary"><Icon name="event" className="text-[18px]" /> {next.round_type} interview · {fmtDateTime(next.scheduled_at)}</p>
        ) : app.status === "Offered" ? (
          <p className="flex items-center gap-2 text-sm font-bold text-on-tertiary-container"><Icon name="celebration" className="text-[18px]" /> You have an offer!</p>
        ) : <span />}
        <Link href={`/candidate/applications/${app.id}`} className="text-sm font-bold text-secondary hover:underline">View Details →</Link>
      </div>
    </article>
  );
}
