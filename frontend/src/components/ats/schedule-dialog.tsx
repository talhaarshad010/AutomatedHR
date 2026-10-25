"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { scheduleInterview, type RoundType } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";
import { isoToLocalInput, localInputToIso } from "@/lib/format";

export const ROUND_LABEL: Record<RoundType, string> = {
  HR: "HR Round (Culture Fit)",
  Technical: "Technical Round (Skill Depth)",
  CEO: "CEO Round (Vision/Final)",
};

export function ScheduleDialog({ open, onOpenChange, applicationId, roundType, candidateName, onScheduled }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applicationId: string;
  roundType: RoundType | null;
  candidateName: string;
  onScheduled?: () => void;
}) {
  const { me } = useAuth();
  const [when, setWhen] = useState(isoToLocalInput(null));
  const [duration, setDuration] = useState(45);
  const [interviewer, setInterviewer] = useState("");
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setWhen(isoToLocalInput(null));
      setInterviewer(me?.full_name || "");
      setLink("");
      setNotes("");
    }
  }, [open, me]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roundType) return;
    setSaving(true);
    try {
      await scheduleInterview({
        application_id: applicationId,
        round_type: roundType,
        scheduled_at: localInputToIso(when),
        duration_minutes: duration,
        interviewer_name: interviewer || undefined,
        meeting_link: link || undefined,
        notes: notes || undefined,
      });
      toast.success(`${ROUND_LABEL[roundType]} scheduled for ${candidateName}`);
      onOpenChange(false);
      onScheduled?.();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-headline text-xl font-extrabold text-primary">Schedule Interview</DialogTitle>
          <DialogDescription>
            {roundType ? `${ROUND_LABEL[roundType]} with ${candidateName}. The candidate is emailed automatically when auto-email is on.` : "No round can be scheduled right now."}
          </DialogDescription>
        </DialogHeader>
        {roundType && (
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date & time" htmlFor="when">
                <Input id="when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required />
              </Field>
              <Field label="Duration (minutes)" htmlFor="duration">
                <Input id="duration" type="number" min={15} max={480} step={15} value={duration} onChange={(e) => setDuration(Number(e.target.value))} required />
              </Field>
            </div>
            <Field label="Interviewer" htmlFor="interviewer">
              <Input id="interviewer" value={interviewer} onChange={(e) => setInterviewer(e.target.value)} placeholder="Name of interviewer" />
            </Field>
            <Field label="Meeting link" htmlFor="link" hint="Google Meet, Zoom or Teams URL (optional)">
              <Input id="link" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://meet.google.com/…" />
            </Field>
            <Field label="Notes for the panel" htmlFor="notes">
              <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Focus areas, agenda…" className="min-h-[72px]" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Scheduling…" : "Schedule & Notify"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
