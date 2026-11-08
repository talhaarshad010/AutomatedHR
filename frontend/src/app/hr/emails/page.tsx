"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  aiDraftEmail, createEmailDraft, discardEmailDraft, emailStatus, listEmailTemplates, listOutbox, sendEmailDraft,
  updateEmailDraft, updateEmailTemplate, type EmailTemplate, type OutboxEmail,
} from "@/lib/api/ats";
import { fetchDirectory, type Employee } from "@/lib/api/endpoints";
import { fmtDateTime, timeAgo } from "@/lib/format";

const MODES: { value: EmailTemplate["delivery_mode"]; label: string }[] = [
  { value: "auto", label: "Send automatically" },
  { value: "draft", label: "Save as draft for review" },
  { value: "off", label: "Off" },
];

type Compose = { id?: string; recipient_email: string; recipient_name?: string; subject: string; body: string };

export default function EmailsPage() {
  const [drafts, setDrafts] = useState<OutboxEmail[] | null>(null);
  const [sent, setSent] = useState<OutboxEmail[] | null>(null);
  const [templates, setTemplates] = useState<EmailTemplate[] | null>(null);
  const [status, setStatus] = useState<{ smtp_configured: boolean; ai_configured: boolean } | null>(null);
  const [compose, setCompose] = useState<Compose | null>(null);
  const [editing, setEditing] = useState<EmailTemplate | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [aiEmployee, setAiEmployee] = useState("");
  const [aiPurpose, setAiPurpose] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    listOutbox("Draft").then(setDrafts).catch((e) => toast.error(e.message));
    listOutbox("sent").then(setSent).catch(() => setSent([]));
    listEmailTemplates().then(setTemplates).catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    load();
    emailStatus().then(setStatus).catch(() => undefined);
    fetchDirectory({ limit: 200 }).then((d) => setEmployees(d.employees)).catch(() => undefined);
  }, [load]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      load();
      return true;
    } catch (err) {
      toast.error((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async () => {
    if (!compose) return;
    const ok = await run(
      () => compose.id
        ? updateEmailDraft(compose.id, { recipient_email: compose.recipient_email, subject: compose.subject, body: compose.body })
        : createEmailDraft(compose),
      "Draft saved",
    );
    if (ok) setCompose(null);
  };

  const sendNow = async () => {
    if (!compose) return;
    setBusy(true);
    try {
      const row = compose.id
        ? await updateEmailDraft(compose.id, { recipient_email: compose.recipient_email, subject: compose.subject, body: compose.body })
        : await createEmailDraft(compose);
      const result = await sendEmailDraft(row.id);
      if (result.status === "Sent") toast.success("Email sent");
      else toast.warning(result.error || "The email could not be delivered.");
      setCompose(null);
      load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const writeWithAi = async () => {
    if (!aiEmployee || aiPurpose.trim().length < 3) return toast.error("Choose an employee and say what the email is for.");
    setBusy(true);
    try {
      const row = await aiDraftEmail(aiEmployee, aiPurpose.trim());
      setAiOpen(false);
      setAiPurpose("");
      setCompose({ id: row.id, recipient_email: row.recipient_email, recipient_name: row.recipient_name ?? undefined, subject: row.subject, body: row.body });
      load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const row = (e: OutboxEmail, draft: boolean) => (
    <li key={e.id} className="flex flex-col gap-3 p-4 transition-colors hover:bg-surface-container-low sm:flex-row sm:items-center">
      <button className="min-w-0 flex-1 text-left" disabled={!draft} onClick={() => setCompose({ id: e.id, recipient_email: e.recipient_email, recipient_name: e.recipient_name ?? undefined, subject: e.subject, body: e.body })}>
        <p className="truncate font-semibold text-primary">{e.subject}</p>
        <p className="truncate text-sm text-on-surface-variant">To {e.recipient_name || e.recipient_email} · {draft ? timeAgo(e.created_at) : fmtDateTime(e.sent_at || e.created_at)}</p>
        {e.error && <p className="text-xs text-error">{e.error}</p>}
      </button>
      <div className="flex shrink-0 items-center gap-2">
        {e.ai_generated && <Badge variant="ai">AI written</Badge>}
        {!draft && <StatusBadge status={e.status === "Sent" ? "Completed" : "Failed"} label={e.status} />}
        {draft ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => confirm("Discard this draft?") && run(() => discardEmailDraft(e.id), "Draft discarded")}>Discard</Button>
            <Button size="sm" onClick={() => setCompose({ id: e.id, recipient_email: e.recipient_email, recipient_name: e.recipient_name ?? undefined, subject: e.subject, body: e.body })}>Review</Button>
          </>
        ) : e.status !== "Sent" && (
          <Button size="sm" variant="outline" onClick={() => run(() => sendEmailDraft(e.id), "Sending retried")}>Retry</Button>
        )}
      </div>
    </li>
  );

  return (
    <div className="space-y-8">
      <PageHeader title="Emails" description="Review drafts, see what was sent, and control the template used for each automatic email.">
        <Button variant="secondary" onClick={() => setCompose({ recipient_email: "", subject: "", body: "" })}><Icon name="edit" className="text-[18px]" /> New Email</Button>
        <Button variant="ai" onClick={() => setAiOpen(true)}><Icon name="auto_awesome" className="text-[18px]" /> Write with AI</Button>
      </PageHeader>

      {status && !status.smtp_configured && (
        <p className="flex items-start gap-2 rounded-xl bg-warning-light p-4 text-sm text-warning">
          <Icon name="warning" className="text-[18px]" /> Email sending isn&apos;t connected yet, so messages are saved here but not delivered. Add SMTP details to the server settings to turn on delivery.
        </p>
      )}

      <Tabs defaultValue="drafts">
        <TabsList>
          <TabsTrigger value="drafts">Drafts{drafts?.length ? ` (${drafts.length})` : ""}</TabsTrigger>
          <TabsTrigger value="sent">Sent</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
        </TabsList>

        <TabsContent value="drafts" className="pt-4">
          {!drafts ? <div className="skeleton h-48" /> : drafts.length ? (
            <ul className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">{drafts.map((e) => row(e, true))}</ul>
          ) : <p className="rounded-xl bg-surface-container-lowest p-12 text-center text-on-surface-variant shadow-ambient">No drafts waiting for review.</p>}
        </TabsContent>

        <TabsContent value="sent" className="pt-4">
          {!sent ? <div className="skeleton h-48" /> : sent.length ? (
            <ul className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">{sent.map((e) => row(e, false))}</ul>
          ) : <p className="rounded-xl bg-surface-container-lowest p-12 text-center text-on-surface-variant shadow-ambient">Nothing has been sent yet.</p>}
        </TabsContent>

        <TabsContent value="templates" className="pt-4">
          <ul className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">
            {(templates ?? []).map((t) => (
              <li key={t.key} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-primary">{t.name}</p>
                  <p className="text-sm text-on-surface-variant">{t.description}</p>
                </div>
                <label className="flex items-center gap-2 text-sm font-medium text-on-surface">
                  <input type="checkbox" className="h-4 w-4 accent-secondary" checked={t.use_ai} onChange={(e) => run(() => updateEmailTemplate(t.key, { use_ai: e.target.checked }), "Template updated")} />
                  Personalise with AI
                </label>
                <select
                  value={t.delivery_mode} aria-label={`When ${t.name} happens`}
                  onChange={(e) => run(() => updateEmailTemplate(t.key, { delivery_mode: e.target.value as EmailTemplate["delivery_mode"] }), "Template updated")}
                  className="h-9 rounded-lg bg-surface-container-highest/70 px-3 text-sm outline-none"
                >
                  {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <Button size="sm" variant="secondary" onClick={() => setEditing(t)}>Edit</Button>
              </li>
            ))}
          </ul>
        </TabsContent>
      </Tabs>

      <Dialog open={!!compose} onOpenChange={(o) => !o && setCompose(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">{compose?.id ? "Review Draft" : "New Email"}</DialogTitle>
            <DialogDescription>Edit anything before sending.</DialogDescription>
          </DialogHeader>
          {compose && (
            <div className="space-y-4">
              <Field label="To" htmlFor="to"><Input id="to" type="email" value={compose.recipient_email} onChange={(e) => setCompose({ ...compose, recipient_email: e.target.value })} /></Field>
              <Field label="Subject" htmlFor="subject"><Input id="subject" value={compose.subject} onChange={(e) => setCompose({ ...compose, subject: e.target.value })} /></Field>
              <Field label="Message" htmlFor="body"><Textarea id="body" value={compose.body} onChange={(e) => setCompose({ ...compose, body: e.target.value })} className="min-h-[260px]" /></Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCompose(null)}>Close</Button>
            <Button variant="secondary" onClick={saveDraft} disabled={busy}>Save Draft</Button>
            <Button onClick={sendNow} disabled={busy}>{busy ? "Working…" : "Send"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={aiOpen} onOpenChange={setAiOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">Write with AI</DialogTitle>
            <DialogDescription>AI writes a personalised draft. You review it before anything is sent.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Employee">
              <select value={aiEmployee} onChange={(e) => setAiEmployee(e.target.value)} className="h-10 w-full rounded-lg bg-surface-container-highest/70 px-3 text-sm outline-none">
                <option value="">Select…</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.first_name} {e.last_name} ({e.employee_id})</option>)}
              </select>
            </Field>
            <Field label="What is this email for?" htmlFor="purpose">
              <Textarea id="purpose" value={aiPurpose} onChange={(e) => setAiPurpose(e.target.value)} placeholder="e.g. Congratulate on completing probation and confirm the new role" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAiOpen(false)}>Cancel</Button>
            <Button variant="ai" onClick={writeWithAi} disabled={busy}>{busy ? "Writing…" : "Create Draft"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">Edit Template: {editing?.name}</DialogTitle>
            <DialogDescription>Words in double braces, such as {"{{name}}"}, are filled in automatically.</DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <Field label="Subject" htmlFor="t-subject"><Input id="t-subject" value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} /></Field>
              <Field label="Message" htmlFor="t-body"><Textarea id="t-body" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} className="min-h-[260px]" /></Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={busy} onClick={async () => {
              if (editing && await run(() => updateEmailTemplate(editing.key, { subject: editing.subject, body: editing.body }), "Template saved")) setEditing(null);
            }}>Save Template</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
