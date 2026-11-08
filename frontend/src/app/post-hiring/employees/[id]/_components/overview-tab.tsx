"use client";

import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { autofillEmployee, updateEmployee, type AutofillSuggestion } from "@/lib/api/ats";
import type { EmployeeProfile } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth";
import { fmtDate, fmtMoney } from "@/lib/format";

type FieldType = "text" | "date" | "number" | "email" | "textarea" | "select";

interface FieldDef {
  key: string;
  label: string;
  type?: FieldType;
  options?: string[];
  source?: "candidate";
}

const SECTIONS: { title: string; icon: string; hrOnly?: boolean; fields: FieldDef[] }[] = [
  {
    title: "Personal Information",
    icon: "person",
    fields: [
      { key: "first_name", label: "First name", source: "candidate" },
      { key: "last_name", label: "Last name", source: "candidate" },
      { key: "cnic", label: "CNIC", source: "candidate" },
      { key: "date_of_birth", label: "Date of birth", type: "date" },
      { key: "gender", label: "Gender", type: "select", options: ["Male", "Female", "Other"] },
      { key: "marital_status", label: "Marital status", type: "select", options: ["Single", "Married", "Divorced", "Widowed"] },
      { key: "nationality", label: "Nationality" },
      { key: "blood_group", label: "Blood group" },
      { key: "highest_qualification", label: "Highest qualification" },
    ],
  },
  {
    title: "Contact Details",
    icon: "call",
    fields: [
      { key: "email", label: "Work / login email", type: "email", source: "candidate" },
      { key: "personal_email", label: "Personal email", type: "email" },
      { key: "phone", label: "Phone", source: "candidate" },
      { key: "city", label: "City" },
      { key: "address", label: "Address", type: "textarea" },
    ],
  },
  {
    title: "Employment Details",
    icon: "work",
    fields: [
      { key: "employee_id", label: "Employee ID" },
      { key: "designation", label: "Designation" },
      { key: "department", label: "Department" },
      { key: "manager_name", label: "Reporting manager" },
      { key: "work_location", label: "Work location" },
      { key: "employment_type", label: "Employment type", type: "select", options: ["Full-Time", "Part-Time", "Contract"] },
      { key: "status", label: "Status", type: "select", options: ["Active", "Probation", "Terminated"] },
      { key: "joining_date", label: "Joining date", type: "date" },
      { key: "confirmation_date", label: "Confirmation date", type: "date" },
    ],
  },
  {
    title: "Emergency Contact",
    icon: "emergency",
    fields: [
      { key: "emergency_contact_name", label: "Name" },
      { key: "emergency_contact_relation", label: "Relationship" },
      { key: "emergency_contact_phone", label: "Phone" },
    ],
  },
  {
    title: "Salary & Bank",
    icon: "payments",
    hrOnly: true,
    fields: [
      { key: "basic_salary", label: "Basic salary (PKR / month)", type: "number" },
      { key: "allowances", label: "Allowances (PKR / month)", type: "number" },
      { key: "bank_name", label: "Bank" },
      { key: "bank_account_title", label: "Account title" },
      { key: "bank_account_number", label: "Account number / IBAN" },
      { key: "tax_number", label: "Tax number (NTN)" },
    ],
  },
  {
    title: "HR Notes",
    icon: "sticky_note_2",
    fields: [{ key: "notes", label: "Notes", type: "textarea" }],
  },
];

function display(field: FieldDef, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.type === "date") return fmtDate(String(value));
  if (field.type === "number") return fmtMoney(Number(value));
  return String(value);
}

export function OverviewTab({ profile, onSaved }: { profile: EmployeeProfile; onSaved?: () => void }) {
  const { me } = useAuth();
  const canEdit = me?.role === "hr_admin";
  const values = useMemo(() => {
    const out: Record<string, unknown> = { ...(profile.employee as unknown as Record<string, unknown>) };
    const cand = profile.candidate as unknown as Record<string, unknown>;
    for (const key of ["first_name", "last_name", "email", "phone", "cnic"]) out[key] = cand[key];
    return out;
  }, [profile]);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [filling, setFilling] = useState(false);
  const [suggestions, setSuggestions] = useState<AutofillSuggestion[] | null>(null);
  const [sources, setSources] = useState<string[]>([]);
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});

  const sections = SECTIONS.filter((s) => !s.hrOnly || canEdit);
  const startEdit = () => {
    const next: Record<string, string> = {};
    for (const section of sections) for (const f of section.fields) next[f.key] = values[f.key] == null ? "" : String(values[f.key]);
    setDraft(next);
    setEditing(true);
  };

  const save = async () => {
    const changes: Record<string, unknown> = {};
    for (const section of sections) {
      for (const f of section.fields) {
        const before = values[f.key] == null ? "" : String(values[f.key]);
        if (draft[f.key] !== before) changes[f.key] = f.type === "number" && draft[f.key] !== "" ? Number(draft[f.key]) : draft[f.key];
      }
    }
    if (!Object.keys(changes).length) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await updateEmployee(profile.employee.id, changes);
      toast.success("Employee details saved");
      setEditing(false);
      onSaved?.();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const runAutofill = async () => {
    setFilling(true);
    try {
      const result = await autofillEmployee(profile.employee.id);
      if (!result.suggestions.length) {
        toast.info("The documents didn't add anything new to this profile.");
        return;
      }
      setSources(result.sources);
      setSuggestions(result.suggestions);
      setAccepted(Object.fromEntries(result.suggestions.map((s) => [s.field, true])));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setFilling(false);
    }
  };

  const applySuggestions = async () => {
    const changes = Object.fromEntries((suggestions ?? []).filter((s) => accepted[s.field]).map((s) => [s.field, s.suggested]));
    if (!Object.keys(changes).length) {
      setSuggestions(null);
      return;
    }
    setSaving(true);
    try {
      await updateEmployee(profile.employee.id, changes);
      toast.success("Profile updated from documents");
      setSuggestions(null);
      onSaved?.();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {canEdit && (
        <div className="flex flex-wrap justify-end gap-3">
          {editing ? (
            <>
              <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save Changes"}</Button>
            </>
          ) : (
            <>
              <Button variant="ai" onClick={runAutofill} disabled={filling}>
                <Icon name="auto_awesome" className="text-[18px]" /> {filling ? "Reading documents…" : "Auto-fill from Documents"}
              </Button>
              <Button onClick={startEdit}><Icon name="edit" className="text-[18px]" /> Edit Details</Button>
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {sections.map((section) => (
          <Card key={section.title} className={section.title === "HR Notes" ? "md:col-span-2" : undefined}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Icon name={section.icon} className="text-[20px] text-secondary" /> {section.title}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {section.fields.map((f) => (
                  <div key={f.key} className={f.type === "textarea" ? "sm:col-span-2" : undefined}>
                    <label htmlFor={`emp-${f.key}`} className="meta-label mb-1 block">{f.label}</label>
                    {!editing ? (
                      <p className="whitespace-pre-line font-medium text-on-surface">{display(f, values[f.key])}</p>
                    ) : f.type === "textarea" ? (
                      <Textarea id={`emp-${f.key}`} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} className="min-h-[72px]" />
                    ) : f.type === "select" ? (
                      <select id={`emp-${f.key}`} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                        className="h-10 w-full rounded-lg bg-surface-container-highest/70 px-3 text-sm outline-none focus:ring-2 focus:ring-secondary/30">
                        <option value="">Not set</option>
                        {f.options?.map((o) => <option key={o}>{o}</option>)}
                      </select>
                    ) : (
                      <Input id={`emp-${f.key}`} type={f.type ?? "text"} min={f.type === "number" ? 0 : undefined} value={draft[f.key]}
                        onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg"><Icon name="beach_access" className="text-[20px] text-secondary" /> Leave Balances</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {profile.leave_balances.map((balance) => (
                <div key={balance.leave_type} className="rounded-xl bg-surface-container-low p-4">
                  <p className="text-sm font-medium text-on-surface-variant">{balance.leave_type}</p>
                  <p className="mt-1 font-headline text-2xl font-extrabold text-primary">{balance.remaining} <span className="text-sm font-medium text-on-surface-variant">remaining</span></p>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-container-high">
                    <div className="h-full bg-cta-gradient" style={{ width: `${(balance.used / (balance.total_allocated || 1)) * 100}%` }} />
                  </div>
                  <div className="mt-2 flex justify-between text-xs text-on-surface-variant"><span>{balance.used} used</span><span>{balance.total_allocated} total</span></div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!suggestions} onOpenChange={(o) => !o && setSuggestions(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl font-extrabold text-primary">Review Details Found in Documents</DialogTitle>
            <DialogDescription>Read from: {sources.join(", ")}. AI can misread documents, so tick only what looks right.</DialogDescription>
          </DialogHeader>
          <ul className="max-h-[50vh] space-y-2 overflow-y-auto">
            {suggestions?.map((s) => (
              <li key={s.field}>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-surface-container-low p-3">
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-secondary" checked={!!accepted[s.field]} onChange={(e) => setAccepted({ ...accepted, [s.field]: e.target.checked })} />
                  <span className="min-w-0 flex-1">
                    <span className="meta-label block">{s.label}</span>
                    <span className="block font-semibold text-on-surface">{s.suggested}</span>
                    <span className="block text-xs text-on-surface-variant">Currently: {s.current || "empty"}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSuggestions(null)}>Cancel</Button>
            <Button onClick={applySuggestions} disabled={saving}>{saving ? "Applying…" : "Apply Selected"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
