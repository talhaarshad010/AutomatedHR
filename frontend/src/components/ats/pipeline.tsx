import { Icon } from "@/components/icon";
import type { ApplicationStatus } from "@/lib/api/ats";
import { cn } from "@/lib/utils";

const STEPS: { key: string; label: string; statuses: ApplicationStatus[] }[] = [
  { key: "applied", label: "Applied", statuses: ["Applied"] },
  { key: "screening", label: "Screening", statuses: ["Screening"] },
  { key: "technical", label: "Interviews", statuses: ["HR_Round", "Technical_Round"] },
  { key: "final", label: "Final Round", statuses: ["CEO_Round", "Finalist"] },
  { key: "offer", label: "Offer", statuses: ["Offered", "Hired"] },
];

/** Horizontal application timeline used in the candidate portal. */
export function PipelineStepper({ status, compact }: { status: ApplicationStatus; compact?: boolean }) {
  const closed = status === "Rejected" || status === "Withdrawn";
  const current = STEPS.findIndex((s) => s.statuses.includes(status));
  return (
    <div className="flex items-center gap-1">
      {STEPS.map((step, i) => {
        const done = !closed && i < current;
        const active = !closed && i === current;
        return (
          <div key={step.key} className="flex flex-1 flex-col gap-1.5">
            <div
              className={cn(
                "h-1.5 rounded-full",
                done ? "bg-secondary" : active ? "bg-on-tertiary-container" : "bg-surface-container-high",
                closed && "bg-surface-container-highest",
              )}
            />
            {!compact && (
              <span className={cn("flex items-center gap-1 text-[11px] font-semibold", active ? "text-primary" : done ? "text-secondary" : "text-outline")}>
                {done && <Icon name="check" className="text-[14px]" />}
                {step.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
