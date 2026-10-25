import { Icon } from "@/components/icon";
import type { ActivityEntry } from "@/lib/api/ats";
import { timeAgo } from "@/lib/format";

const CATEGORY_ICON: Record<string, string> = {
  pipeline: "swap_horiz",
  engine: "bolt",
  email: "mail",
  settings: "tune",
  jobs: "work",
};

export function ActivityFeed({ items, empty = "No activity yet." }: { items: ActivityEntry[]; empty?: string }) {
  if (!items.length) return <p className="text-sm text-on-surface-variant">{empty}</p>;
  return (
    <ol className="space-y-4">
      {items.map((a) => (
        <li key={a.id} className="flex gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-container-high text-secondary">
            <Icon name={CATEGORY_ICON[a.category] || "history"} className="text-[16px]" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-on-surface">{a.event}</p>
            <p className="text-xs text-on-surface-variant">{a.actor_name || "System"} · {timeAgo(a.created_at)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
