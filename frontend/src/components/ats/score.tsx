import { cn } from "@/lib/utils";

/** Circular match-score dial (AI surfaces use the tertiary "intelligence" palette). */
export function ScoreRing({ value, size = 120, label = "Match Score", className }: {
  value: number | null | undefined; size?: number; label?: string; className?: string;
}) {
  const v = Math.max(0, Math.min(100, Number(value ?? 0)));
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="fill-none stroke-surface-container-high" />
        <circle
          cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={value == null ? c : c * (1 - v / 100)}
          className="fill-none stroke-on-tertiary-container transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute text-center">
        <p className="font-headline text-3xl font-extrabold text-primary">{value == null ? "—" : `${Math.round(v)}%`}</p>
        <p className="meta-label text-[9px]">{label}</p>
      </div>
    </div>
  );
}

/** Pill showing an AI score on the tertiary-fixed surface, as in the ranked table mockup. */
export function ScorePill({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value == null) {
    return <span className={cn("rounded-md bg-surface-container-high px-2.5 py-1 text-xs font-bold text-outline", className)}>Scoring…</span>;
  }
  return (
    <span className={cn("rounded-md bg-tertiary-fixed px-2.5 py-1 font-headline text-sm font-extrabold text-on-tertiary-fixed-variant", className)}>
      {Math.round(Number(value))}%
    </span>
  );
}

export function ScoreBar({ label, value, weight, hint }: { label: string; value?: number | null; weight?: number; hint?: string }) {
  const v = Math.max(0, Math.min(100, Number(value ?? 0)));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-on-surface">{label}</p>
        <p className="text-sm font-bold text-primary">
          {value == null ? "—" : `${Math.round(v)}%`}
          {weight !== undefined && <span className="ml-2 text-xs font-medium text-outline">× {Math.round(weight * 100)}%</span>}
        </p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-container-high">
        <div className="h-full rounded-full bg-ai-gradient transition-all duration-700" style={{ width: `${v}%` }} />
      </div>
      {hint && <p className="text-xs text-on-surface-variant">{hint}</p>}
    </div>
  );
}
