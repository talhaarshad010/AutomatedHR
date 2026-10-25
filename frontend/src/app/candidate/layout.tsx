"use client";

import { AppShell } from "@/components/shell/app-shell";
import { RoleGate } from "@/components/shell/role-gate";

const CANDIDATE: ["candidate"] = ["candidate"];

export default function CandidateLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate allow={CANDIDATE}>
      <AppShell>{children}</AppShell>
    </RoleGate>
  );
}
