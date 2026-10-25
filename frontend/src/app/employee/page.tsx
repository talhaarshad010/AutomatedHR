"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { KPICard } from "@/components/ui/kpi-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchEmployeeProfile, type EmployeeProfile } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";

export default function EmployeeHome() {
  const { me } = useAuth();
  const [profile, setProfile] = useState<EmployeeProfile | null>(null);

  useEffect(() => {
    if (me?.employee?.id) fetchEmployeeProfile(me.employee.id).then(setProfile).catch(() => setProfile(null));
  }, [me]);

  const emp = me?.employee;
  const balances = profile?.leave_balances ?? [];
  const probation = profile?.probation;

  return (
    <div className="space-y-10">
      <header>
        <p className="meta-label text-secondary">{emp?.employee_id}</p>
        <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">Welcome, {me?.full_name?.split(" ")[0] || "there"}</h1>
        <p className="mt-2 text-on-surface-variant">{emp?.designation} · {emp?.department} {emp && <StatusBadge status={emp.status} />}</p>
      </header>

      <section className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        {balances.length ? balances.map((b) => (
          <KPICard key={b.leave_type} title={`${b.leave_type} leave`} value={b.remaining} caption={`of ${b.total_allocated} days`} color="secondary" />
        )) : <KPICard title="Leave balance" value={0} caption="Not allocated yet" color="secondary" />}
        {probation && <KPICard title="Probation ends" value={Math.max(0, Math.ceil((new Date(probation.end_date).getTime() - Date.now()) / 86400000))} suffix=" days" caption={fmtDate(probation.end_date)} color="primary" />}
      </section>

      <section className="grid gap-6 md:grid-cols-3">
        {[
          { href: "/employee/attendance", icon: "schedule", title: "Attendance", body: "Check in, check out and see your log." },
          { href: "/employee/leaves", icon: "beach_access", title: "Leaves", body: "Request time off and track approvals." },
          { href: "/employee/performance", icon: "trending_up", title: "Performance", body: "Read and acknowledge your reviews." },
        ].map((c) => (
          <Link key={c.href} href={c.href} className="card-hover rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-cta-gradient text-white"><Icon name={c.icon} /></span>
            <h2 className="font-headline text-lg font-bold text-primary">{c.title}</h2>
            <p className="text-sm text-on-surface-variant">{c.body}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
