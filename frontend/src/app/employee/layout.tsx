"use client";

import { AppShell } from "@/components/shell/app-shell";
import { RoleGate } from "@/components/shell/role-gate";

const EMPLOYEE: ["employee"] = ["employee"];

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate allow={EMPLOYEE}>
      <AppShell>{children}</AppShell>
    </RoleGate>
  );
}
