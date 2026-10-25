"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  acknowledgeReview, addReviewFeedback, createReview, listReviews, submitReview,
  type PerformanceReview, type ReviewInput, type ReviewType,
} from "@/lib/api/ats";
import { fetchDirectory, type Employee } from "@/lib/api/endpoints";
import { isStaff, useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const TYPES: ReviewType[] = ["Probation", "Quarterly", "Annual", "Ad Hoc"];

function Stars({ value }: { value: number | null }) {
  return (
    <span className="flex">
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name="star" filled={!!value && i <= value} className={cn("text-[18px]", value && i <= value ? "text-warning" : "text-outline-variant")} />
      ))}
    </span>
  );
}

const EMPTY: ReviewInput = { employee_id: "", review_period_start: "", review_period_end: "", review_type: "Quarterly", overall_rating: 3 };

export function PerformanceView() {
  const { me } = useAuth();
  const staff = isStaff(me?.role);
  const [reviews, setReviews] = useState<PerformanceReview[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ReviewInput>(EMPTY);
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    listReviews().then(setReviews).catch((e) => { toast.error(e.message); setReviews([]); });
  }, []);

  useEffect(() => {
    load();
    if (staff) fetchDirectory({ limit: 200 }).then((d) => setEmployees(d.employees)).catch(() => setEmployees([]));
  }, [load, staff]);

  const names = useMemo(() => Object.fromEntries(employees.map((e) => [e.id, `${e.first_name ?? ""} ${e.last_name ?? ""}`.trim() || e.employee_id])), [employees]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      load();
      return true;
    } catch (err) {
      toast.error((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.employee_id || !form.review_period_start || !form.review_period_end) return toast.error("Choose an employee and the review period.");
    if (await act(() => createReview(form), "Draft review created")) {
      setOpen(false);
      setForm(EMPTY);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Performance Management" description={staff ? "Draft, submit and track employee performance reviews." : "Your performance reviews — add your perspective and acknowledge."}>
        {staff && <Button onClick={() => setOpen(true)}><Icon name="add" className="text-[18px]" /> New Review</Button>}
      </PageHeader>

      {!reviews ? <div className="skeleton h-64 w-full" /> : !reviews.length ? (
        <div className="rounded-xl bg-surface-container-lowest p-16 text-center shadow-ambient">
          <Icon name="star" className="mb-2 text-4xl text-outline" />
          <p className="font-headline font-bold text-primary">No performance reviews yet</p>
          <p className="text-sm text-on-surface-variant">{staff ? "Create a review for an employee to get started." : "Your manager hasn't shared a review yet."}</p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {reviews.map((r) => (
            <article key={r.id} className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="meta-label">{r.review_type} review · {fmtDate(r.review_period_start)} – {fmtDate(r.review_period_end)}</p>
                  <h3 className="font-headline text-lg font-bold text-primary">{staff ? names[r.employee_id] || "Employee" : "Your review"}</h3>
                </div>
                <StatusBadge status={r.status === "Submitted" ? "Sent" : r.status === "Acknowledged" ? "Completed" : "Draft"} label={r.status} />
              </div>
              <Stars value={r.overall_rating} />
              {r.manager_feedback && <div><p className="meta-label mb-1">Manager feedback</p><p className="text-sm text-on-surface">{r.manager_feedback}</p></div>}
              {r.achievements && <div><p className="meta-label mb-1">Achievements</p><p className="text-sm text-on-surface">{r.achievements}</p></div>}
              {r.areas_for_improvement && <div><p className="meta-label mb-1">Areas for improvement</p><p className="text-sm text-on-surface">{r.areas_for_improvement}</p></div>}
              {r.goals && <div><p className="meta-label mb-1">Goals</p><p className="text-sm text-on-surface">{r.goals}</p></div>}
              {r.employee_feedback && <div className="rounded-lg bg-surface-container-low p-3"><p className="meta-label mb-1">Employee response</p><p className="text-sm text-on-surface">{r.employee_feedback}</p></div>}

              {staff && r.status === "Draft" && (
                <Button size="sm" disabled={busy} onClick={() => act(() => submitReview(r.id), "Review shared with the employee")}>Submit to Employee</Button>
              )}
              {!staff && r.status !== "Draft" && (
                <div className="space-y-3">
                  <Textarea placeholder="Add your perspective…" value={feedback[r.id] ?? ""} onChange={(e) => setFeedback({ ...feedback, [r.id]: e.target.value })} className="min-h-[72px]" />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" disabled={busy || !feedback[r.id]?.trim()} onClick={() => act(() => addReviewFeedback(r.id, feedback[r.id]), "Feedback saved")}>Save Feedback</Button>
                    {r.status === "Submitted" && <Button size="sm" disabled={busy} onClick={() => act(() => acknowledgeReview(r.id), "Review acknowledged")}>Acknowledge</Button>}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">New performance review</DialogTitle>
            <DialogDescription>Saved as a draft. Submit it when you&apos;re ready to share it with the employee.</DialogDescription>
          </DialogHeader>
          <form onSubmit={create} className="space-y-4">
            <Field label="Employee">
              <select value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} className="h-10 w-full rounded-lg bg-surface-container-highest/70 px-3 text-sm outline-none focus:ring-2 focus:ring-secondary/30">
                <option value="">Select…</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{names[e.id]} · {e.designation}</option>)}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Type">
                <select value={form.review_type} onChange={(e) => setForm({ ...form, review_type: e.target.value as ReviewType })} className="h-10 w-full rounded-lg bg-surface-container-highest/70 px-3 text-sm outline-none">
                  {TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Period start"><Input type="date" value={form.review_period_start} onChange={(e) => setForm({ ...form, review_period_start: e.target.value })} /></Field>
              <Field label="Period end"><Input type="date" value={form.review_period_end} onChange={(e) => setForm({ ...form, review_period_end: e.target.value })} /></Field>
            </div>
            <Field label={`Overall rating (${form.overall_rating}/5)`}>
              <input type="range" min={1} max={5} value={form.overall_rating ?? 3} onChange={(e) => setForm({ ...form, overall_rating: Number(e.target.value) })} className="w-full accent-secondary" />
            </Field>
            <Field label="Manager feedback"><Textarea value={form.manager_feedback ?? ""} onChange={(e) => setForm({ ...form, manager_feedback: e.target.value })} className="min-h-[72px]" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Achievements"><Textarea value={form.achievements ?? ""} onChange={(e) => setForm({ ...form, achievements: e.target.value })} className="min-h-[64px]" /></Field>
              <Field label="Areas for improvement"><Textarea value={form.areas_for_improvement ?? ""} onChange={(e) => setForm({ ...form, areas_for_improvement: e.target.value })} className="min-h-[64px]" /></Field>
            </div>
            <Field label="Goals for next period"><Textarea value={form.goals ?? ""} onChange={(e) => setForm({ ...form, goals: e.target.value })} className="min-h-[64px]" /></Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>Save Draft</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
