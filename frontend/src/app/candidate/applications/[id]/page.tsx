"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { PipelineStepper } from "@/components/ats/pipeline";
import { ROUND_LABEL } from "@/components/ats/schedule-dialog";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { getApplication, respondToOffer, withdrawApplication, type ApplicationDetail } from "@/lib/api/ats";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";

export default function CandidateApplicationPage() {
  const { id } = useParams<{ id: string }>();
  const [app, setApp] = useState<ApplicationDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => getApplication(id).then(setApp).catch((e) => toast.error(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!app) return <div className="skeleton h-96 w-full" />;
  const offer = app.offer;
  const canWithdraw = !["Rejected", "Withdrawn", "Hired", "Offered"].includes(app.status);

  return (
    <div className="space-y-8">
      <Link href="/candidate/applications" className="inline-flex items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-primary">
        <Icon name="arrow_back" className="text-[18px]" /> My Applications
      </Link>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="meta-label">{app.job.req_code} · Applied {fmtDate(app.applied_at)}</p>
          <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">{app.job.title}</h1>
          <p className="mt-1 text-on-surface-variant">{[app.job.department, app.job.location, app.job.work_mode].filter(Boolean).join(" • ")}</p>
        </div>
        <StatusBadge status={app.status} label={app.stage_label} />
      </header>

      <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
        <PipelineStepper status={app.status} />
        {app.status === "Rejected" && <p className="mt-4 text-sm text-on-surface-variant">Thank you for applying. The team decided not to move forward this time — keep an eye on new roles that match your profile.</p>}
      </section>

      {offer && (
        <section className="relative overflow-hidden rounded-xl bg-primary p-8 text-white shadow-float">
          <p className="meta-label text-on-primary-container">Offer Letter</p>
          <h2 className="mt-1 font-headline text-3xl font-extrabold">{offer.designation}</h2>
          <p className="text-on-primary-container">{offer.department} · {fmtMoney(offer.salary)} / month · joining {fmtDate(offer.joining_date)}</p>
          <p className="mt-1 text-xs text-on-primary-container">Respond by {fmtDate(offer.expiry_date)}</p>
          {offer.status === "Sent" ? (
            <div className="mt-6 flex flex-wrap gap-3">
              <Button variant="ai" disabled={busy} onClick={() => act(() => respondToOffer(offer.id, "Accepted"), "Offer accepted — welcome aboard! Continue to onboarding.")}>Accept Offer</Button>
              <Button variant="secondary" disabled={busy} onClick={() => confirm("Decline this offer?") && act(() => respondToOffer(offer.id, "Rejected"), "Offer declined")}>Decline</Button>
            </div>
          ) : (
            <p className="mt-6 font-bold">Status: {offer.status}{offer.status === "Accepted" && <> · <Link href="/candidate/onboarding" className="underline">Continue to onboarding →</Link></>}</p>
          )}
          <div className="absolute -bottom-8 -right-8 h-40 w-40 rounded-full bg-secondary/30 blur-2xl" />
        </section>
      )}

      <section className="space-y-4">
        <h2 className="font-headline text-xl font-bold text-primary">Interviews</h2>
        {app.rounds.filter((r) => r.status !== "Cancelled").length ? app.rounds.filter((r) => r.status !== "Cancelled").map((r) => (
          <div key={r.id} className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-ambient sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary-fixed text-on-secondary-fixed-variant"><Icon name={r.status === "Completed" ? "check" : "event"} /></span>
              <div>
                <p className="font-bold text-primary">{ROUND_LABEL[r.round_type]}</p>
                <p className="text-sm text-on-surface-variant">{fmtDateTime(r.scheduled_at)} · {r.duration_minutes} min{r.interviewer_name ? ` · with ${r.interviewer_name}` : ""}</p>
              </div>
            </div>
            {r.status === "Scheduled" && r.meeting_link ? (
              <a href={r.meeting_link} target="_blank" rel="noreferrer"><Button size="sm" variant="ai"><Icon name="videocam" className="text-[16px]" /> Join</Button></a>
            ) : <StatusBadge status={r.status} />}
          </div>
        )) : <p className="text-sm text-on-surface-variant">No interviews scheduled yet. You&apos;ll get an email when the team books one.</p>}
      </section>

      {canWithdraw && (
        <Button variant="ghost" disabled={busy} onClick={() => confirm("Withdraw this application?") && act(() => withdrawApplication(app.id), "Application withdrawn")}>
          <Icon name="undo" className="text-[18px]" /> Withdraw application
        </Button>
      )}
    </div>
  );
}
