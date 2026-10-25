import { format, formatDistanceToNowStrict, parseISO } from "date-fns";

export function fmtDate(value?: string | null, pattern = "d MMM yyyy"): string {
  if (!value) return "—";
  try {
    return format(parseISO(value), pattern);
  } catch {
    return value;
  }
}

export function fmtDateTime(value?: string | null): string {
  return fmtDate(value, "EEE, d MMM yyyy · HH:mm");
}

export function timeAgo(value?: string | null): string {
  if (!value) return "";
  try {
    return `${formatDistanceToNowStrict(parseISO(value))} ago`;
  } catch {
    return "";
  }
}

export function fmtMoney(value?: number | null): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value);
}

export function salaryRange(min?: number | null, max?: number | null): string | null {
  if (!min && !max) return null;
  const k = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v));
  if (min && max) return `PKR ${k(min)} – ${k(max)}`;
  return `PKR ${k((min || max) as number)}`;
}

export function pct(value?: number | null, digits = 0): string {
  if (value === null || value === undefined) return "—";
  return `${Number(value).toFixed(digits)}%`;
}

/** Convert a local datetime-input value to ISO with offset. */
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

export function isoToLocalInput(value?: string | null): string {
  const d = value ? new Date(value) : new Date(Date.now() + 24 * 3600 * 1000);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}
