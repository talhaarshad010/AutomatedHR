"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { listChanges, undoChange, type ChangeEntry } from "@/lib/api/ats";
import { fmtDateTime } from "@/lib/format";

export default function ChangeHistoryPage() {
  const [changes, setChanges] = useState<ChangeEntry[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    listChanges().then(setChanges).catch((e) => { toast.error(e.message); setChanges([]); });
  }, []);

  useEffect(() => { load(); }, [load]);

  const undo = async (change: ChangeEntry) => {
    setBusy(change.id);
    try {
      await undoChange(change.id);
      toast.success(`Undone: ${change.label}`);
      load();
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 409 && !change.undone_at && confirm(`${e.message}\n\nUndo anyway and overwrite the newer change?`)) {
        await undoChange(change.id, true).then(() => { toast.success(`Undone: ${change.label}`); load(); }).catch((x: Error) => toast.error(x.message));
      } else {
        toast.error(e.message);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Change History" description="Every change made by HR, with the option to undo it. Emails already sent can't be recalled." />
      {!changes ? <div className="skeleton h-64 w-full" /> : !changes.length ? (
        <div className="rounded-xl bg-surface-container-lowest p-16 text-center shadow-ambient">
          <Icon name="history" className="mb-2 text-4xl text-outline" />
          <p className="font-headline font-bold text-primary">No changes yet</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">
          {changes.map((c) => (
            <li key={c.id} className="flex flex-col gap-3 p-4 transition-colors hover:bg-surface-container-low sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className={c.undone_at ? "font-semibold text-outline line-through" : "font-semibold text-primary"}>{c.label}</p>
                <p className="text-xs text-on-surface-variant">{c.actor_name || "System"} · {fmtDateTime(c.created_at)}</p>
              </div>
              {c.undone_at ? (
                <StatusBadge status="Cancelled" label={`Undone by ${c.undone_by ?? "HR"}`} />
              ) : (
                <Button size="sm" variant="outline" onClick={() => undo(c)} disabled={busy === c.id}>
                  <Icon name="undo" className="text-[16px]" /> {busy === c.id ? "Undoing…" : "Undo"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
