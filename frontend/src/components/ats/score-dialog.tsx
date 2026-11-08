"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { scoreRoundManually } from "@/lib/api/ats";

/** Enter a score by hand, or edit an existing one (AI or manual). */
export function ScoreDialog({ open, onOpenChange, roundId, title, currentScore, currentNotes, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roundId: string;
  title: string;
  currentScore?: number | null;
  currentNotes?: string | null;
  onSaved?: () => void;
}) {
  const [score, setScore] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setScore(currentScore != null ? String(currentScore) : "");
      setNotes(currentNotes ?? "");
    }
  }, [open, currentScore, currentNotes]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(score);
    if (score === "" || Number.isNaN(value) || value < 0 || value > 10) return toast.error("Enter a score between 0 and 10.");
    setSaving(true);
    try {
      const result = await scoreRoundManually(roundId, value, notes || undefined);
      toast.success(`Score saved: ${value}/10 (${result.passed ? "passed" : "below pass mark"})`);
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-headline text-xl font-extrabold text-primary">{currentScore != null ? "Edit Score" : "Enter Score"}</DialogTitle>
          <DialogDescription>{title}. The candidate&apos;s overall score updates automatically.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <Field label="Score out of 10" htmlFor="score">
            <Input id="score" type="number" min={0} max={10} step={0.1} value={score} onChange={(e) => setScore(e.target.value)} autoFocus required />
          </Field>
          <Field label="Interviewer notes" htmlFor="score-notes">
            <Textarea id="score-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why this score?" className="min-h-[88px]" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save Score"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
