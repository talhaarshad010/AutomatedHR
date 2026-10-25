import { cn } from "@/lib/utils";

export function SkillChips({ skills, tone = "neutral", max, className }: {
  skills: string[]; tone?: "neutral" | "match" | "missing" | "ai"; max?: number; className?: string;
}) {
  // Parsers can emit the same skill twice (e.g. from different resume sections)
  const unique = skills.filter((s, i) => skills.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i);
  const shown = max ? unique.slice(0, max) : unique;
  const rest = max ? unique.length - shown.length : 0;
  const toneClass = {
    neutral: "bg-surface-container-high text-on-surface-variant",
    match: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
    missing: "bg-error-container/60 text-on-error-container",
    ai: "bg-secondary-fixed text-on-secondary-fixed-variant",
  }[tone];
  if (!skills.length) return <p className="text-sm text-outline">None</p>;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {shown.map((s) => (
        <span key={s} className={cn("rounded-md px-2 py-1 text-xs font-semibold", toneClass)}>{s}</span>
      ))}
      {rest > 0 && <span className="rounded-md px-2 py-1 text-xs font-semibold text-outline">+{rest} more</span>}
    </div>
  );
}
