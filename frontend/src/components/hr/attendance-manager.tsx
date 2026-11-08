"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  downloadFile, getAttendanceGrid, importAttendance, markAttendance,
  type AttendanceMarkInput, type AttendanceStatusValue, type GridEmployee, type GridRecord,
} from "@/lib/api/ats";
import { cn } from "@/lib/utils";

const STATUSES: { value: AttendanceStatusValue; short: string; on: string }[] = [
  { value: "Present", short: "P", on: "bg-emerald-500 text-white" },
  { value: "Late", short: "L", on: "bg-amber-500 text-white" },
  { value: "Absent", short: "A", on: "bg-rose-500 text-white" },
  { value: "Leave", short: "Lv", on: "bg-sky-500 text-white" },
];
const CYCLE: (AttendanceStatusValue | null)[] = ["Present", "Late", "Absent", "Leave", null];

const toIso = (d: Date) => format(d, "yyyy-MM-dd");

/* ─── Daily ───────────────────────────────────────────────────────── */

type DayRow = { status: AttendanceStatusValue | null; check_in: string; check_out: string; notes: string };

function DailyTab() {
  const [day, setDay] = useState(toIso(new Date()));
  const [employees, setEmployees] = useState<GridEmployee[] | null>(null);
  const [saved, setSaved] = useState<Record<string, DayRow>>({});
  const [rows, setRows] = useState<Record<string, DayRow>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await getAttendanceGrid(day, day);
      const list = data.employees.filter((e) => e.joining_date <= day);
      const base: Record<string, DayRow> = {};
      for (const e of list) {
        const r = data.records.find((x) => x.employee_id === e.id);
        base[e.id] = { status: r?.status ?? null, check_in: r?.check_in ?? "", check_out: r?.check_out ?? "", notes: r?.notes ?? "" };
      }
      setEmployees(list);
      setSaved(base);
      setRows(base);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [day]);

  useEffect(() => { load(); }, [load]);

  const dirty = Object.keys(rows).filter((id) => JSON.stringify(rows[id]) !== JSON.stringify(saved[id]));
  const update = (id: string, change: Partial<DayRow>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...change } }));
  const shift = (days: number) => {
    const d = new Date(`${day}T12:00:00`);
    d.setDate(d.getDate() + days);
    setDay(toIso(d));
  };

  const markAll = () => setRows((r) => Object.fromEntries(Object.entries(r).map(([id, v]) => [id, v.status ? v : { ...v, status: "Present" as const }])));

  const save = async () => {
    setBusy(true);
    try {
      const records: AttendanceMarkInput[] = dirty.map((id) => ({
        employee_id: id, date: day, status: rows[id].status,
        ...(rows[id].status ? { check_in: rows[id].check_in || null, check_out: rows[id].check_out || null, notes: rows[id].notes || null } : {}),
      }));
      await markAttendance(records, `Marked attendance for ${format(new Date(`${day}T12:00:00`), "d MMM yyyy")}`);
      toast.success("Attendance saved");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-ambient">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={() => shift(-1)} aria-label="Previous day"><Icon name="chevron_left" /></Button>
          <Input type="date" value={day} max={toIso(new Date())} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-44" aria-label="Attendance date" />
          <Button variant="ghost" size="icon" onClick={() => shift(1)} disabled={day >= toIso(new Date())} aria-label="Next day"><Icon name="chevron_right" /></Button>
          <span className="font-headline font-bold text-primary">{format(new Date(`${day}T12:00:00`), "EEEE")}</span>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={markAll}>Mark Unmarked as Present</Button>
          <Button onClick={save} disabled={!dirty.length || busy}>{busy ? "Saving…" : `Save${dirty.length ? ` (${dirty.length})` : ""}`}</Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl bg-surface-container-lowest shadow-ambient">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-surface-container-low">
            <tr>{["ID", "Employee", "Status", "Check in", "Check out", "Notes"].map((h) => <th key={h} className="meta-label px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!employees ? (
              <tr><td colSpan={6} className="p-4"><div className="skeleton h-24 w-full" /></td></tr>
            ) : !employees.length ? (
              <tr><td colSpan={6} className="p-10 text-center text-on-surface-variant">No employees had joined by this date.</td></tr>
            ) : employees.map((e) => {
              const row = rows[e.id];
              if (!row) return null;
              return (
                <tr key={e.id} className={cn("transition-colors", dirty.includes(e.id) && "bg-secondary-fixed/30")}>
                  <td className="px-4 py-2 font-mono font-semibold">{e.employee_id}</td>
                  <td className="px-4 py-2"><p className="font-semibold text-primary">{e.name}</p><p className="text-xs text-on-surface-variant">{e.designation}</p></td>
                  <td className="px-4 py-2">
                    <div className="flex gap-1">
                      {STATUSES.map((s) => (
                        <button key={s.value} onClick={() => update(e.id, { status: row.status === s.value ? null : s.value })} aria-pressed={row.status === s.value}
                          className={cn("rounded-md px-2.5 py-1 text-xs font-bold transition", row.status === s.value ? s.on : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest")}>
                          {s.value}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-2"><Input type="time" value={row.check_in} disabled={!row.status} onChange={(ev) => update(e.id, { check_in: ev.target.value })} className="h-9 w-28" aria-label={`Check in for ${e.name}`} /></td>
                  <td className="px-4 py-2"><Input type="time" value={row.check_out} disabled={!row.status} onChange={(ev) => update(e.id, { check_out: ev.target.value })} className="h-9 w-28" aria-label={`Check out for ${e.name}`} /></td>
                  <td className="px-4 py-2"><Input value={row.notes} disabled={!row.status} onChange={(ev) => update(e.id, { notes: ev.target.value })} className="h-9" placeholder="Optional" aria-label={`Notes for ${e.name}`} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ─── Monthly ─────────────────────────────────────────────────────── */

function MonthlyTab() {
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));
  const [employees, setEmployees] = useState<GridEmployee[] | null>(null);
  const [saved, setSaved] = useState<Record<string, AttendanceStatusValue>>({});
  const [cells, setCells] = useState<Record<string, AttendanceStatusValue | null>>({});
  const [busy, setBusy] = useState(false);

  const days = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => new Date(y, m - 1, i + 1));
  }, [month]);
  const today = toIso(new Date());

  const load = useCallback(async () => {
    try {
      const data = await getAttendanceGrid(toIso(days[0]), toIso(days[days.length - 1]));
      const map: Record<string, AttendanceStatusValue> = {};
      data.records.forEach((r: GridRecord) => { map[`${r.employee_id}|${r.date}`] = r.status; });
      setEmployees(data.employees.filter((e) => e.joining_date <= toIso(days[days.length - 1])));
      setSaved(map);
      setCells(map);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const isWorking = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6;
  const allowed = (e: GridEmployee, iso: string) => iso >= e.joining_date && iso <= today;
  const dirtyKeys = Array.from(new Set([...Object.keys(saved), ...Object.keys(cells)])).filter((k) => (saved[k] ?? null) !== (cells[k] ?? null));

  const cycle = (key: string) => setCells((c) => ({ ...c, [key]: CYCLE[(CYCLE.indexOf(c[key] ?? null) + 1) % CYCLE.length] }));

  const fillPresent = (list: GridEmployee[]) => setCells((c) => {
    const next = { ...c };
    for (const e of list) for (const d of days) {
      const iso = toIso(d);
      if (isWorking(d) && allowed(e, iso) && !next[`${e.id}|${iso}`]) next[`${e.id}|${iso}`] = "Present";
    }
    return next;
  });

  const save = async () => {
    setBusy(true);
    try {
      const records = dirtyKeys.map((key) => {
        const [employee_id, date] = key.split("|");
        return { employee_id, date, status: cells[key] ?? null };
      });
      await markAttendance(records, `Updated monthly attendance for ${format(days[0], "MMMM yyyy")}`);
      toast.success("Monthly attendance saved");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-ambient">
        <div className="flex flex-wrap items-center gap-4">
          <Input type="month" value={month} max={format(new Date(), "yyyy-MM")} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" aria-label="Attendance month" />
          <div className="flex flex-wrap gap-3 text-xs font-semibold text-on-surface-variant">
            {STATUSES.map((s) => <span key={s.value} className="flex items-center gap-1"><span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold", s.on)}>{s.short}</span>{s.value}</span>)}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => employees && fillPresent(employees)}>Fill Working Days as Present</Button>
          <Button onClick={save} disabled={!dirtyKeys.length || busy}>{busy ? "Saving…" : `Save${dirtyKeys.length ? ` (${dirtyKeys.length})` : ""}`}</Button>
        </div>
      </div>
      <p className="text-sm text-on-surface-variant">Click a day to change it: Present, Late, Absent, Leave, then blank.</p>

      <div className="overflow-x-auto rounded-xl bg-surface-container-lowest shadow-ambient">
        {!employees ? <div className="skeleton m-4 h-40" /> : (
          <table className="border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th className="meta-label sticky left-0 z-10 min-w-[190px] bg-surface-container-low px-3 py-2 text-left">Employee</th>
                {days.map((d) => (
                  <th key={d.getDate()} className={cn("w-8 min-w-8 bg-surface-container-low py-2 text-center font-bold", !isWorking(d) && "text-outline")}>
                    {d.getDate()}<br /><span className="font-medium">{format(d, "EEEEE")}</span>
                  </th>
                ))}
                <th className="bg-surface-container-low px-3" />
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="sticky left-0 z-10 bg-surface-container-lowest px-3 py-1.5">
                    <p className="font-semibold text-primary">{e.name}</p><p className="font-mono text-[11px] text-on-surface-variant">{e.employee_id}</p>
                  </td>
                  {days.map((d) => {
                    const iso = toIso(d);
                    const key = `${e.id}|${iso}`;
                    const value = cells[key] ?? null;
                    const style = STATUSES.find((s) => s.value === value);
                    const changed = (saved[key] ?? null) !== value;
                    return (
                      <td key={iso} className="p-0.5 text-center">
                        <button
                          disabled={!allowed(e, iso)} onClick={() => cycle(key)} aria-label={`${e.name}, ${iso}: ${value ?? "not marked"}`}
                          className={cn("h-7 w-7 rounded text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-30",
                            style ? style.on : isWorking(d) ? "bg-surface-container-high hover:bg-surface-container-highest" : "bg-surface-container-low",
                            changed && "ring-2 ring-secondary ring-offset-1")}
                        >
                          {style?.short ?? ""}
                        </button>
                      </td>
                    );
                  })}
                  <td className="px-2"><Button size="sm" variant="ghost" onClick={() => fillPresent([e])}>Fill</Button></td>
                </tr>
              ))}
              {!employees.length && <tr><td colSpan={days.length + 2} className="p-10 text-center text-sm text-on-surface-variant">No employees for this month.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* ─── Import ──────────────────────────────────────────────────────── */

function ImportTab() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ imported: number; errors: { line: number; error: string }[] } | null>(null);
  const [from, setFrom] = useState(format(new Date(), "yyyy-MM-01"));
  const [to, setTo] = useState(toIso(new Date()));

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await importAttendance(file);
      setResult(r);
      if (r.imported) toast.success(`${r.imported} attendance record${r.imported === 1 ? "" : "s"} imported`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
        <h2 className="font-headline text-lg font-bold text-primary">Import from CSV</h2>
        <p className="text-sm text-on-surface-variant">
          Columns: <code>employee_id</code>, <code>date</code>, <code>status</code>, and optionally <code>check_in</code>, <code>check_out</code>, <code>notes</code>.
          Dates can be YYYY-MM-DD or DD/MM/YYYY. Status can be Present, Absent, Late, Leave (or P, A, L, Lv). Existing days are replaced.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => downloadFile("/post-hiring/attendance/import-template", "attendance_template.csv").catch((e) => toast.error(e.message))}>
            <Icon name="download" className="text-[18px]" /> Download Template
          </Button>
          <Button onClick={() => input.current?.click()} disabled={busy}>
            <Icon name="upload_file" className="text-[18px]" /> {busy ? "Importing…" : "Choose CSV File"}
          </Button>
          <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        </div>
        {result && (
          <div className="space-y-2 rounded-lg bg-surface-container-low p-4 text-sm">
            <p className="font-bold text-primary">{result.imported} imported, {result.errors.length} skipped</p>
            {!!result.errors.length && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-on-error-container">
                {result.errors.map((e) => <li key={e.line}>Line {e.line}: {e.error}</li>)}
              </ul>
            )}
          </div>
        )}
      </section>
      <section className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
        <h2 className="font-headline text-lg font-bold text-primary">Export to CSV</h2>
        <div className="flex flex-wrap gap-3">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-44" aria-label="Export from" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-44" aria-label="Export to" />
        </div>
        <Button variant="outline" onClick={() => downloadFile("/post-hiring/attendance/export.csv", `attendance_${from}_${to}.csv`, { start_date: from, end_date: to }).catch((e) => toast.error(e.message))}>
          <Icon name="download" className="text-[18px]" /> Download Attendance
        </Button>
      </section>
    </div>
  );
}

export function AttendanceManager() {
  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" description="Mark daily or monthly attendance, correct past days, and import from CSV." />
      <Tabs defaultValue="daily">
        <TabsList>
          <TabsTrigger value="daily">Daily</TabsTrigger>
          <TabsTrigger value="monthly">Monthly</TabsTrigger>
          <TabsTrigger value="import">Import / Export</TabsTrigger>
        </TabsList>
        <TabsContent value="daily" className="pt-4"><DailyTab /></TabsContent>
        <TabsContent value="monthly" className="pt-4"><MonthlyTab /></TabsContent>
        <TabsContent value="import" className="pt-4"><ImportTab /></TabsContent>
      </Tabs>
    </div>
  );
}
