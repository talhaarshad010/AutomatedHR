"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { AuthFrame } from "@/components/shell/auth-frame";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { homeForRole, useAuth } from "@/lib/auth";

function LoginForm() {
  const { signIn, session, me, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && session && me) router.replace(params.get("redirect") || homeForRole(me.role));
  }, [loading, session, me, router, params]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const profile = await signIn(email.trim(), password);
      toast.success(`Welcome back${profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}!`);
      router.replace(params.get("redirect") || homeForRole(profile.role));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-10 pt-4 md:pt-16">
      <div>
        <p className="mb-2 font-headline text-xs font-bold uppercase tracking-widest text-secondary">Sign in</p>
        <h2 className="font-headline text-3xl font-extrabold text-primary">Access your workspace</h2>
        <p className="mt-2 text-sm text-on-surface-variant">Candidates, HR, managers and employees all sign in here.</p>
      </div>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-12" placeholder="you@company.com" />
        </Field>
        <Field label="Secret Key" htmlFor="password">
          <div className="relative">
            <Input id="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-12 pr-12" placeholder="••••••••" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-outline" aria-label={show ? "Hide password" : "Show password"}>
              <Icon name={show ? "visibility_off" : "visibility"} className="text-[20px]" />
            </button>
          </div>
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign In"} <Icon name="arrow_forward" className="text-[18px]" />
        </Button>
      </form>
      <p className="text-sm text-on-surface-variant">
        Looking for a role?{" "}
        <Link href="/register" className="font-bold text-secondary hover:underline">Create a candidate profile</Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <AuthFrame headline="Welcome back to" accent="Talent Intelligence." blurb="Sign in to track applications, rank candidates, analyse interviews and manage your team — in one workspace.">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthFrame>
  );
}
