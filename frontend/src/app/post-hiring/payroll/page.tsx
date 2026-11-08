"use client";

import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KPICard } from "@/components/ui/kpi-card";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { downloadFile, generatePayroll, getPayroll, payrollAiSummary, setPayrollStatus, updatePayrollItem, type PayrollDetail } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";

const n = (v: number) => new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(v);

export default function PayrollPage() {
  const { me } = useAuth();
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));
  const [data, setData] = useState<PayrollDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getPayroll(month));
    } catch (err) {
      if ((err as { status?: number }).status === 404) setData(null);
      else toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { load(); }, [load]);

  const act = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await fn();
      if (done) toast.success(done);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (me && me.role !== "hr_admin") {
    return <p className="rounded-xl bg-surface-container-lowest p-12 text-center text-on-surface-variant shadow-ambient">Payroll is available to HR Admins only.</p>;
  }

  const locked = data?.run.status === "Approved";
  const label = format(new Date(`${month}-15T12:00:00`), "MMMM yyyy");

  return (
    <div className="space-y-8">
      <PageHeader title="Payroll" description="Calculate monthly pay from salaries and attendance, then send the approval report to finance.">
        <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" aria-label="Payroll month" />
        <Button onClick={() => act("generate", () => generatePayroll(month), "Payroll calculated")} disabled={busy === "generate" || locked}>
          <Icon name="calculate" className="text-[18px]" /> {busy === "generate" ? "Calculating…" : data ? "Recalculate" : "Generate Payroll"}
        </Button>
      </PageHeader>

      {loading ? <div className="skeleton h-64 w-full" /> : !data ? (
        <div className="rounded-xl bg-surface-container-lowest p-16 text-center shadow-ambient">
          <Icon name="payments" className="mb-2 text-4xl text-outline" />
          <p className="font-headline font-bold text-primary">No payroll for {label} yet</p>
          <p className="text-sm text-on-surface-variant">Generate it to calculate pay from current salaries and attendance.</p>
        </div>
      ) : (
        <>
          <section className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
            <KPICard title="Employees" value={data.totals.headcount} color="primary" />
            <KPICard title="Gross (PKR)" value={data.totals.gross} color="blue" />
            <KPICard title="Deductions (PKR)" value={data.totals.deductions} color="rose" />
            <KPICard title="Net Payable (PKR)" value={data.totals.net} color="emerald" />
          </section>

          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-surface-container-lowest p-4 shadow-ambient">
            <div className="flex items-center gap-3">
              <StatusBadge status={data.run.status === "Approved" ? "Approved" : data.run.status === "Submitted" ? "Sent" : "Draft"} label={data.run.status} />
              <p className="text-sm text-on-surface-variant">
                {data.run.working_days} working days · prepared by {data.run.prepared_by}
                {data.run.approved_by && ` · approved by ${data.run.approved_by}${data.run.approved_at ? ` on ${fmtDateTime(data.run.approved_at)}` : ""}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => downloadFile(`/payroll/${month}/report.pdf`, `payroll_approval_${month}.pdf`).catch((e) => toast.error(e.message))}><Icon name="picture_as_pdf" className="text-[18px]" /> Approval Report</Button>
              <Button variant="outline" onClick={() => downloadFile(`/payroll/${month}/export.csv`, `payroll_${month}.csv`).catch((e) => toast.error(e.message))}><Icon name="download" className="text-[18px]" /> CSV</Button>
              {data.run.status === "Draft" && <Button onClick={() => act("status", () => setPayrollStatus(month, "Submitted"), "Marked as sent to finance")} disabled={busy === "status"}>Send to Finance</Button>}
              {data.run.status === "Submitted" && (
                <Button onClick={() => {
                  const by = prompt("Approved by (finance approver's name):");
                  if (by?.trim()) act("status", () => setPayrollStatus(month, "Approved", by.trim()), "Payroll approved");
                }} disabled={busy === "status"}>Record Approval</Button>
              )}
              {data.run.status !== "Draft" && <Button variant="ghost" onClick={() => act("status", () => setPayrollStatus(month, "Draft"), "Payroll reopened")}>Reopen</Button>}
            </div>
          </section>

          <section className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-headline text-lg font-bold text-primary">Summary for Finance</h2>
              <Button size="sm" variant="ai" onClick={() => act("ai", () => payrollAiSummary(month))} disabled={busy === "ai" || locked}>
                <Icon name="auto_awesome" className="text-[16px]" /> {busy === "ai" ? "Writing…" : data.run.ai_summary ? "Rewrite with AI" : "Write with AI"}
              </Button>
            </div>
            <p className="leading-relaxed text-on-surface">{data.run.ai_summary || "No summary yet. AI can summarise totals and flag anything finance should check."}</p>
          </section>

          <div className="overflow-x-auto rounded-xl bg-surface-container-lowest shadow-ambient">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-surface-container-low">
                <tr>{["ID", "Employee", "Basic", "Allowances", "Present", "Late", "Leave", "Absent", "Unmarked", "Deductions", "Adjustment", "Net Pay", "Checks"].map((h) => <th key={h} className="meta-label px-3 py-3">{h}</th>)}</tr>
              </thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id} className="transition-colors hover:bg-surface-container-low">
                    <td className="px-3 py-2 font-mono font-semibold">{i.employee_code}</td>
                    <td className="px-3 py-2"><p className="font-semibold text-primary">{i.employee_name}</p><p className="text-xs text-on-surface-variant">{i.department}</p></td>
                    <td className="px-3 py-2">{n(i.basic_salary)}</td>
                    <td className="px-3 py-2">{n(i.allowances)}</td>
                    <td className="px-3 py-2">{i.present_days}</td>
                    <td className="px-3 py-2">{i.late_days}</td>
                    <td className="px-3 py-2">{i.leave_days}</td>
                    <td className="px-3 py-2">{i.absent_days}</td>
                    <td className="px-3 py-2">{i.unmarked_days}</td>
                    <td className="px-3 py-2 text-error">{n(i.deductions)}</td>
                    <td className="px-3 py-2">
                      <Input
                        type="number" defaultValue={i.adjustment} disabled={locked} className="h-8 w-24" aria-label={`Adjustment for ${i.employee_name}`}
                        onBlur={(e) => {
                          const value = Number(e.target.value || 0);
                          if (value !== Number(i.adjustment)) act(`item-${i.id}`, () => updatePayrollItem(i.id, { adjustment: value }));
                        }}
                      />
                    </td>
                    <td className="px-3 py-2 font-headline font-extrabold text-primary">{n(i.net_pay)}</td>
                    <td className="px-3 py-2 text-xs text-warning">{i.flags.join(", ")}</td>
                  </tr>
                ))}
                {!data.items.length && <tr><td colSpan={13} className="p-10 text-center text-on-surface-variant">No employees were active this month.</td></tr>}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-on-surface-variant">
            Rules used: Monday to Friday are working days. Approved leave and late days are paid. Each absent day, and each working day before joining, is deducted at the daily rate
            (basic + allowances, divided by working days). Unmarked days are not deducted but are flagged. Use Adjustment for bonuses, tax or other changes.
          </p>
        </>
      )}
    </div>
  );
}
