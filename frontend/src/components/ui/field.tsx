import { cn } from "@/lib/utils";

/** Label + control + optional hint/error, with the metadata-label typography. */
export function Field({ label, htmlFor, hint, error, children, className }: {
  label: string; htmlFor?: string; hint?: string; error?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="meta-label block">{label}</label>
      {children}
      {error ? <p className="text-xs font-medium text-error">{error}</p> : hint && <p className="text-xs text-on-surface-variant">{hint}</p>}
    </div>
  );
}
