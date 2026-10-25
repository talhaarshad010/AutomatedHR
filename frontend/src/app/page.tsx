"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { homeForRole, useAuth } from "@/lib/auth";

export default function Home() {
  const { session, me, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(session && me ? homeForRole(me.role) : "/login");
  }, [loading, session, me, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface">
      <span className="meta-label">Loading…</span>
    </div>
  );
}
