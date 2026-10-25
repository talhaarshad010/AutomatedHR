"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { homeForRole, useAuth, type Role } from "@/lib/auth";

/** Client-side guard: redirects to /login without a session, or to the user's own portal on a role mismatch. */
export function RoleGate({ allow, children }: { allow: Role[]; children: React.ReactNode }) {
  const { session, me, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const allowed = !!me && allow.includes(me.role);

  useEffect(() => {
    if (loading) return;
    if (!session) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    } else if (me && !allow.includes(me.role)) {
      router.replace(homeForRole(me.role));
    }
  }, [loading, session, me, allow, router, pathname]);

  if (loading || !allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <div className="flex items-center gap-3 text-on-surface-variant">
          <span className="h-2 w-2 animate-pulse rounded-full bg-on-tertiary-container" />
          <span className="meta-label">Loading workspace…</span>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
