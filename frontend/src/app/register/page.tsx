"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useDropzone } from "react-dropzone";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { AuthFrame } from "@/components/shell/auth-frame";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { previewResume, registerCandidate, type ResumePreview } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const ACCEPT = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
};

export default function RegisterPage() {
  const { signIn } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ full_name: "", email: "", cnic: "", phone: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [preview, setPreview] = useState<ResumePreview | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const onDrop = useCallback(async (accepted: File[]) => {
    const picked = accepted[0];
    if (!picked) return;
    setFile(picked);
    setPreview(null);
    setAnalyzing(true);
    try {
      const result = await previewResume(picked);
      setPreview(result);
      setForm((f) => ({
        ...f,
        full_name: f.full_name || result.name || "",
        email: f.email || result.email || "",
        phone: f.phone || result.phone || "",
      }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    accept: ACCEPT,
    maxSize: 10 * 1024 * 1024,
    multiple: false,
    noClick: true,
    onDropRejected: (rejections) => toast.error(rejections[0]?.errors[0]?.message || "File not accepted"),
  });

  const validate = () => {
    const next: Record<string, string> = {};
    if (form.full_name.trim().length < 2) next.full_name = "Enter your full name.";
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = "Enter a valid email address.";
    if (form.cnic && !/^\d{5}-?\d{7}-?\d$/.test(form.cnic.trim())) next.cnic = "Use the format 00000-0000000-0.";
    if (form.password.length < 8) next.password = "Use at least 8 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      await registerCandidate({ ...form, email: form.email.trim().toLowerCase(), resume: file });
      await signIn(form.email.trim().toLowerCase(), form.password);
      toast.success("Profile created — welcome to Recruito!");
      router.replace("/candidate");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame
      headline="Architect Your"
      accent="Future Career."
      blurb="Join the next generation of talent intelligence. Our AI-driven platform matches your unique profile with the right opportunities."
    >
      <form onSubmit={submit} className="mx-auto max-w-3xl space-y-12">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-2">
          <div className="space-y-8">
            <div>
              <p className="mb-2 font-headline text-xs font-bold uppercase tracking-widest text-secondary">Step 01</p>
              <h2 className="font-headline text-2xl font-bold text-primary">Core Identity</h2>
            </div>
            <div className="space-y-5">
              <Field label="Full Name" htmlFor="full_name" error={errors.full_name}>
                <Input id="full_name" className="h-12" value={form.full_name} onChange={set("full_name")} placeholder="e.g. Ayesha Siddiqui" autoComplete="name" />
              </Field>
              <Field label="Email" htmlFor="email" error={errors.email}>
                <Input id="email" type="email" className="h-12" value={form.email} onChange={set("email")} placeholder="you@example.com" autoComplete="email" />
              </Field>
              <Field label="CNIC / ID Number" htmlFor="cnic" error={errors.cnic}>
                <Input id="cnic" className="h-12" value={form.cnic} onChange={set("cnic")} placeholder="00000-0000000-0" />
              </Field>
              <Field label="Contact Number" htmlFor="phone">
                <Input id="phone" type="tel" className="h-12" value={form.phone} onChange={set("phone")} placeholder="+92 300 1234567" autoComplete="tel" />
              </Field>
              <Field label="Secret Key" htmlFor="password" error={errors.password} hint="At least 8 characters">
                <div className="relative">
                  <Input id="password" type={showPassword ? "text" : "password"} className="h-12 pr-12" value={form.password} onChange={set("password")} placeholder="••••••••" autoComplete="new-password" />
                  <button type="button" onClick={() => setShowPassword((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-outline" aria-label="Toggle password visibility">
                    <Icon name={showPassword ? "visibility_off" : "visibility"} className="text-[20px]" />
                  </button>
                </div>
              </Field>
            </div>
          </div>

          <div className="space-y-8">
            <div>
              <p className="mb-2 font-headline text-xs font-bold uppercase tracking-widest text-secondary">Step 02</p>
              <h2 className="font-headline text-2xl font-bold text-primary">Intelligence Import</h2>
            </div>
            <div {...getRootProps()} className="group cursor-pointer" onClick={open}>
              <input {...getInputProps()} />
              <div
                className={cn(
                  "flex h-72 w-full flex-col items-center justify-center space-y-4 rounded-xl border-2 border-dashed p-8 text-center transition-all duration-300",
                  isDragActive ? "border-secondary bg-secondary-fixed/40" : "border-outline-variant/40 bg-surface-container-lowest hover:bg-surface-container-low",
                )}
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary/10 text-secondary transition-transform group-hover:scale-110">
                  <Icon name={file ? "description" : "upload_file"} className="text-3xl" />
                </span>
                <div>
                  <p className="font-headline font-bold text-on-surface">{file ? file.name : "Drop Resume Here"}</p>
                  <p className="mt-1 text-sm text-on-surface-variant">PDF or DOCX (Max 10MB)</p>
                </div>
                <span className="mt-4 rounded-full px-6 py-2 font-headline text-xs font-bold text-secondary ring-1 ring-secondary transition-colors group-hover:bg-secondary group-hover:text-white">
                  {file ? "Replace File" : "Browse Files"}
                </span>
              </div>
            </div>

            {(analyzing || preview) && (
              <div className="flex items-center gap-4 rounded-xl bg-surface-container-low p-5">
                {analyzing ? (
                  <span className="relative flex items-center justify-center">
                    <span className="h-10 w-10 animate-spin rounded-full border-4 border-secondary/20 border-t-secondary" />
                    <Icon name="analytics" filled className="absolute text-sm text-secondary" />
                  </span>
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant">
                    <Icon name="check" />
                  </span>
                )}
                <div>
                  <p className="text-sm font-bold text-on-surface">{analyzing ? "Analyzing Document Structure…" : "Resume parsed"}</p>
                  <p className="text-[10px] uppercase tracking-tight text-on-surface-variant">
                    {analyzing
                      ? "AI extraction in progress (first run loads the models)"
                      : `${preview?.skills.length ?? 0} skills · ${preview?.experience_count ?? 0} roles · ${preview?.education.length ?? 0} degrees`}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {preview && (
          <div className="space-y-6 pt-2">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-primary">Detected Expertise</h3>
              <span className="rounded bg-tertiary-fixed px-2 py-1 text-[10px] font-bold text-on-tertiary-fixed">{preview.skills.length} SKILLS</span>
            </div>
            {preview.skills.length ? (
              <div className="flex flex-wrap gap-2">
                {preview.skills.slice(0, 24).map((skill) => (
                  <span key={skill} className="flex items-center gap-2 rounded-lg bg-surface-container-lowest px-3 py-1.5 shadow-sm">
                    <span className="text-xs font-medium text-on-surface">{skill}</span>
                    <Icon name="verified" className="text-xs text-secondary" />
                  </span>
                ))}
                {preview.skills.length > 24 && <span className="px-3 py-1.5 text-xs font-bold text-outline">+{preview.skills.length - 24} more</span>}
              </div>
            ) : (
              <p className="text-sm text-on-surface-variant">No skills recognised — you can still continue and edit your profile later.</p>
            )}
          </div>
        )}

        <div className="flex flex-col-reverse items-start justify-between gap-6 pt-4 sm:flex-row sm:items-center">
          <p className="max-w-sm text-xs text-on-surface-variant">
            By creating an account you allow Recruito&apos;s models to parse your resume to match you with roles. Already registered?{" "}
            <Link href="/login" className="font-bold text-secondary hover:underline">Sign in</Link>
          </p>
          <Button type="submit" size="lg" disabled={submitting || analyzing}>
            {submitting ? "Creating profile…" : "Create Profile"} <Icon name="arrow_forward" className="text-[18px]" />
          </Button>
        </div>
      </form>
    </AuthFrame>
  );
}
