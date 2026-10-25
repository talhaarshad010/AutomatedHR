"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SkillChips } from "@/components/ats/skill-chips";
import { TagInput } from "@/components/ats/tag-input";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { myResumeUrl, replaceMyResume, updateMyProfile } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";

export default function ProfilePage() {
  const { me, refresh } = useAuth();
  const p = me?.profile;
  const [form, setForm] = useState({ full_name: "", phone: "", cnic: "", headline: "", location: "", linkedin: "", github: "" });
  const [skills, setSkills] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!p) return;
    setForm({
      full_name: p.full_name || "", phone: p.phone || "", cnic: p.cnic || "", headline: p.headline || "",
      location: p.location || "", linkedin: p.links?.linkedin || "", github: p.links?.github || "",
    });
    setSkills(p.skills || []);
  }, [p]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { linkedin, github, ...rest } = form;
      await updateMyProfile({ ...rest, links: { ...(linkedin && { linkedin }), ...(github && { github }) }, skills });
      await refresh();
      toast.success("Profile saved");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const upload = async (file?: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const r = await replaceMyResume(file);
      toast.success(`${r.resume_filename} uploaded — parsing skills in the background.`);
      setTimeout(refresh, 6000);
      await refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="space-y-8">
      <PageHeader title="My Profile" description="Keep your details and resume current — the matching engine uses them for recommendations." />
      <div className="grid gap-8 xl:grid-cols-[1fr_380px]">
        <form onSubmit={save} className="space-y-6 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="fn"><Input id="fn" value={form.full_name} onChange={set("full_name")} /></Field>
            <Field label="Headline" htmlFor="hl"><Input id="hl" value={form.headline} onChange={set("headline")} placeholder="e.g. Backend Engineer" /></Field>
            <Field label="Contact number" htmlFor="ph"><Input id="ph" value={form.phone} onChange={set("phone")} /></Field>
            <Field label="CNIC" htmlFor="cn"><Input id="cn" value={form.cnic} onChange={set("cnic")} /></Field>
            <Field label="Location" htmlFor="lo"><Input id="lo" value={form.location} onChange={set("location")} /></Field>
            <Field label="Email"><Input value={me?.email || ""} disabled /></Field>
            <Field label="LinkedIn" htmlFor="li"><Input id="li" value={form.linkedin} onChange={set("linkedin")} placeholder="https://linkedin.com/in/…" /></Field>
            <Field label="GitHub / Portfolio" htmlFor="gh"><Input id="gh" value={form.github} onChange={set("github")} placeholder="https://github.com/…" /></Field>
          </div>
          <Field label="Skills" hint="Detected from your resume — edit freely"><TagInput value={skills} onChange={setSkills} /></Field>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save Profile"}</Button>
        </form>

        <aside className="space-y-6">
          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <h2 className="mb-4 font-headline text-lg font-bold text-primary">Resume</h2>
            {p?.resume_filename ? (
              <button onClick={() => myResumeUrl().then((u) => window.open(u, "_blank", "noopener")).catch((e) => toast.error(e.message))} className="mb-4 flex w-full items-center gap-3 rounded-lg bg-surface-container-low p-3 text-left text-sm font-semibold text-primary hover:bg-surface-container-high">
                <Icon name="description" className="text-secondary" /><span className="flex-1 truncate">{p.resume_filename}</span><Icon name="open_in_new" className="text-[16px] text-outline" />
              </button>
            ) : <p className="mb-4 text-sm text-on-surface-variant">No resume yet.</p>}
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-ai-gradient px-4 py-2.5 text-sm font-bold text-white">
              <Icon name="upload_file" className="text-[18px]" /> {uploading ? "Uploading…" : p?.resume_filename ? "Replace Resume" : "Upload Resume"}
              <input type="file" accept=".pdf,.docx" className="hidden" disabled={uploading} onChange={(e) => upload(e.target.files?.[0])} />
            </label>
          </div>
          {!!p?.skills?.length && (
            <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <h2 className="mb-4 font-headline text-lg font-bold text-primary">Detected Expertise</h2>
              <SkillChips skills={p.skills} tone="ai" max={20} />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
