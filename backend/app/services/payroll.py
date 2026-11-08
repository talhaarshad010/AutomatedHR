"""Monthly payroll: attendance-based pay calculation and the finance approval report."""

from __future__ import annotations

import calendar
import io
from datetime import date
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..core.supabase_client import get_supabase_admin
from .attendance_marks import fetch_range

HIGH_ABSENCE_DAYS = 5


def month_bounds(period: date) -> tuple[date, date]:
    return period, period.replace(day=calendar.monthrange(period.year, period.month)[1])


def weekdays(start: date, end: date) -> list[date]:
    return [date.fromordinal(d) for d in range(start.toordinal(), end.toordinal() + 1) if date.fromordinal(d).weekday() < 5]


def calculate_item(employee: dict[str, Any], rows: list[dict[str, Any]], working: list[date]) -> dict[str, Any]:
    """Pay for one employee. Rules: Monday-Friday working days; approved leave is paid; each absent
    day and each working day before joining is deducted at the daily rate; unmarked days are not
    deducted but are flagged for review."""
    joining = date.fromisoformat(employee["joining_date"])
    payable = [d for d in working if d >= joining]
    by_day = {r["date"]: r["status"] for r in rows}
    statuses = [by_day.get(d.isoformat()) for d in payable]
    present, late, leave, absent = (statuses.count(s) for s in ("Present", "Late", "Leave", "Absent"))
    unmarked = statuses.count(None)

    basic = float(employee.get("basic_salary") or 0)
    allowances = float(employee.get("allowances") or 0)
    gross = basic + allowances
    daily = gross / len(working) if working else 0
    deductions = round((absent + len(working) - len(payable)) * daily, 2)

    flags = []
    if basic <= 0:
        flags.append("No salary on record")
    if not employee.get("bank_account_number"):
        flags.append("No bank account")
    if unmarked:
        flags.append(f"{unmarked} day(s) not marked")
    if absent >= HIGH_ABSENCE_DAYS:
        flags.append(f"High absence ({absent} days)")
    if len(payable) < len(working):
        flags.append("Joined mid-month")

    return {
        "basic_salary": basic, "allowances": allowances, "payable_days": len(payable),
        "present_days": present, "late_days": late, "leave_days": leave, "absent_days": absent,
        "unmarked_days": unmarked, "deductions": deductions, "flags": flags,
    }


def generate(period: date, prepared_by: str) -> dict[str, Any]:
    """Create or refresh a run from current salaries and attendance, keeping manual adjustments."""
    sb = get_supabase_admin()
    start, end = month_bounds(period)
    working = weekdays(start, end)
    existing = sb.table("payroll_run").select("*").eq("period", period.isoformat()).limit(1).execute().data
    if existing:
        run = sb.table("payroll_run").update({"working_days": len(working), "prepared_by": prepared_by}).eq("id", existing[0]["id"]).execute().data[0]
    else:
        run = sb.table("payroll_run").insert({"period": period.isoformat(), "working_days": len(working), "prepared_by": prepared_by}).execute().data[0]

    previous = {i["employee_id"]: i for i in sb.table("payroll_item").select("*").eq("run_id", run["id"]).execute().data}
    employees = sb.table("employee").select("*, candidate(first_name, last_name)").neq("status", "Terminated").lte(
        "joining_date", end.isoformat()).order("employee_id").execute().data
    attendance = fetch_range(start, end)

    payload = []
    for emp in employees:
        cand = emp.get("candidate") or {}
        item = calculate_item(emp, [r for r in attendance if r["employee_id"] == emp["id"]], working)
        old = previous.get(emp["id"], {})
        adjustment = float(old.get("adjustment") or 0)
        payload.append({
            **item,
            "run_id": run["id"], "employee_id": emp["id"], "employee_code": emp["employee_id"],
            "employee_name": f"{cand.get('first_name', '')} {cand.get('last_name', '')}".strip(),
            "department": emp["department"], "designation": emp["designation"], "bank_account": emp.get("bank_account_number"),
            "adjustment": adjustment, "notes": old.get("notes"),
            "net_pay": round(item["basic_salary"] + item["allowances"] - item["deductions"] + adjustment, 2),
        })
    stale = [i["id"] for e, i in previous.items() if e not in {p["employee_id"] for p in payload}]
    if stale:
        sb.table("payroll_item").delete().in_("id", stale).execute()
    if payload:
        sb.table("payroll_item").upsert(payload, on_conflict="run_id,employee_id").execute()
    return run


def totals(items: list[dict[str, Any]]) -> dict[str, float]:
    return {
        "headcount": len(items),
        "gross": round(sum(float(i["basic_salary"]) + float(i["allowances"]) for i in items), 2),
        "deductions": round(sum(float(i["deductions"]) for i in items), 2),
        "adjustments": round(sum(float(i["adjustment"]) for i in items), 2),
        "net": round(sum(float(i["net_pay"]) for i in items), 2),
    }


def money(value: Any) -> str:
    return f"{float(value):,.0f}"


def approval_pdf(run: dict[str, Any], items: list[dict[str, Any]]) -> bytes:
    """Printable payroll approval report for finance."""
    period = date.fromisoformat(run["period"])
    styles = getSampleStyleSheet()
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=landscape(A4), leftMargin=12 * mm, rightMargin=12 * mm, topMargin=12 * mm, bottomMargin=12 * mm,
                            title=f"Payroll approval {period:%B %Y}")
    t = totals(items)
    story: list[Any] = [
        Paragraph(f"Payroll Approval Report: {period:%B %Y}", styles["Title"]),
        Paragraph(
            f"Status: <b>{run['status']}</b> &nbsp; Working days: <b>{run['working_days']}</b> &nbsp; Employees: <b>{t['headcount']}</b> "
            f"&nbsp; Gross: <b>PKR {money(t['gross'])}</b> &nbsp; Deductions: <b>PKR {money(t['deductions'])}</b> "
            f"&nbsp; Net payable: <b>PKR {money(t['net'])}</b>", styles["Normal"]),
        Spacer(1, 6 * mm),
    ]
    if run.get("ai_summary"):
        story += [Paragraph("<b>Summary</b>", styles["Normal"]), Paragraph(run["ai_summary"], styles["Normal"]), Spacer(1, 5 * mm)]

    header = ["ID", "Employee", "Department", "Bank a/c", "Basic", "Allow.", "P", "L", "Lv", "A", "Unm.", "Deduct.", "Adjust.", "Net pay", "Flags"]
    small = styles["BodyText"].clone("small", fontSize=7, leading=8.5)
    data: list[list[Any]] = [header]
    for i in items:
        data.append([
            i["employee_code"], Paragraph(i["employee_name"], small), Paragraph(i.get("department") or "", small), i.get("bank_account") or "-",
            money(i["basic_salary"]), money(i["allowances"]), i["present_days"], i["late_days"], i["leave_days"], i["absent_days"], i["unmarked_days"],
            money(i["deductions"]), money(i["adjustment"]), money(i["net_pay"]), Paragraph(", ".join(i.get("flags") or []), small),
        ])
    data.append(["", "Total", "", "", "", "", "", "", "", "", "", money(t["deductions"]), money(t["adjustments"]), money(t["net"]), ""])
    table = Table(data, repeatRows=1, colWidths=[13*mm, 38*mm, 28*mm, 30*mm, 18*mm, 16*mm, 8*mm, 8*mm, 8*mm, 8*mm, 9*mm, 18*mm, 16*mm, 20*mm, 35*mm])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4f46e5")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cbd5e1")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ALIGN", (4, 1), (13, -1), "RIGHT"),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"), ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#eef2ff")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -2), [colors.white, colors.HexColor("#f8fafc")]),
    ]))
    story += [table, Spacer(1, 12 * mm)]
    story.append(Table(
        [[f"Prepared by: {run.get('prepared_by') or '____________________'}",
          f"Approved by (Finance): {run.get('approved_by') or '____________________'}",
          "Signature / Date: ____________________"]],
        colWidths=[90 * mm, 90 * mm, 90 * mm],
    ))
    doc.build(story)
    return buffer.getvalue()
