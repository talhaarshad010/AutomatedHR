"use client";

import { AppShell } from "@/components/shell/app-shell";
import { RoleGate } from "@/components/shell/role-gate";
import { STAFF_ROLES } from "@/lib/auth";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate allow={STAFF_ROLES}>
      <AppShell>{children}</AppShell>
    </RoleGate>
  );
}
