"""Monthly payroll and the approval report for finance (HR Admin only)."""

from __future__ import annotations

import csv
import io
from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response as RawResponse, StreamingResponse

from ..core.auth import get_current_hr_admin
from ..core.supabase_client import get_supabase_admin
from ..schemas.ats import PayrollItemUpdate, PayrollStatusUpdate
from ..schemas.auth import CurrentUser
from ..services import gemini, payroll

router = APIRouter(prefix="/payroll", tags=["Payroll"])


def _period(value: str) -> date:
    try:
        return datetime.strptime(value, "%Y-%m").date()
    except ValueError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use the month format YYYY-MM.")


def _run_or_404(period: date) -> dict[str, Any]:
    rows = get_supabase_admin().table("payroll_run").select("*").eq("period", period.isoformat()).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No payroll has been generated for this month.")
    return rows[0]


def _items(run_id: str) -> list[dict[str, Any]]:
    return get_supabase_admin().table("payroll_item").select("*").eq("run_id", run_id).order("employee_code").execute().data


def _full(run: dict[str, Any]) -> dict[str, Any]:
    items = _items(run["id"])
    return {"run": run, "items": items, "totals": payroll.totals(items)}


@router.get("")
async def list_runs(_user: CurrentUser = Depends(get_current_hr_admin)) -> list[dict[str, Any]]:
    return get_supabase_admin().table("payroll_run").select("*").order("period", desc=True).limit(36).execute().data


@router.post("/generate")
def generate(month: str = Query(...), current_user: CurrentUser = Depends(get_current_hr_admin)) -> dict[str, Any]:
    period = _period(month)
    existing = get_supabase_admin().table("payroll_run").select("status").eq("period", period.isoformat()).limit(1).execute().data
    if existing and existing[0]["status"] == "Approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "This payroll is approved. Reopen it before recalculating.")
    return _full(payroll.generate(period, current_user.full_name or current_user.email))


@router.get("/{month}")
async def get_run(month: str, _user: CurrentUser = Depends(get_current_hr_admin)) -> dict[str, Any]:
    return _full(_run_or_404(_period(month)))


@router.patch("/items/{item_id}")
async def update_item(item_id: UUID, payload: PayrollItemUpdate, _user: CurrentUser = Depends(get_current_hr_admin)) -> dict[str, Any]:
    sb = get_supabase_admin()
    rows = sb.table("payroll_item").select("*, run:run_id(status)").eq("id", str(item_id)).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payroll item not found.")
    item = rows[0]
    if item["run"]["status"] == "Approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "This payroll is approved. Reopen it before editing.")
    changes = payload.model_dump(exclude_unset=True)
    if "adjustment" in changes:
        adjustment = float(changes["adjustment"] or 0)
        changes["adjustment"] = adjustment
        changes["net_pay"] = round(float(item["basic_salary"]) + float(item["allowances"]) - float(item["deductions"]) + adjustment, 2)
    return sb.table("payroll_item").update(changes).eq("id", item["id"]).execute().data[0]


@router.post("/{month}/status")
async def set_status(month: str, payload: PayrollStatusUpdate, current_user: CurrentUser = Depends(get_current_hr_admin)) -> dict[str, Any]:
    run = _run_or_404(_period(month))
    update: dict[str, Any] = {"status": payload.status}
    if payload.status == "Approved":
        update["approved_by"] = payload.approved_by or current_user.full_name or current_user.email
        update["approved_at"] = datetime.now(timezone.utc).isoformat()
    else:
        update["approved_by"] = None
        update["approved_at"] = None
    return get_supabase_admin().table("payroll_run").update(update).eq("id", run["id"]).execute().data[0]


@router.post("/{month}/ai-summary")
def ai_summary(month: str, _user: CurrentUser = Depends(get_current_hr_admin)) -> dict[str, Any]:
    run = _run_or_404(_period(month))
    items = _items(run["id"])
    facts = {
        "month": run["period"][:7], "working_days": run["working_days"], "totals": payroll.totals(items),
        "employees_with_flags": [{"employee": i["employee_name"], "flags": i["flags"]} for i in items if i["flags"]],
    }
    try:
        summary = gemini.payroll_summary(facts)
    except gemini.GeminiUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))
    return get_supabase_admin().table("payroll_run").update({"ai_summary": summary}).eq("id", run["id"]).execute().data[0]


@router.get("/{month}/report.pdf")
def report_pdf(month: str, _user: CurrentUser = Depends(get_current_hr_admin)) -> RawResponse:
    run = _run_or_404(_period(month))
    return RawResponse(payroll.approval_pdf(run, _items(run["id"])), media_type="application/pdf",
                       headers={"Content-Disposition": f'attachment; filename="payroll_approval_{month}.pdf"'})


@router.get("/{month}/export.csv")
async def export_csv(month: str, _user: CurrentUser = Depends(get_current_hr_admin)) -> StreamingResponse:
    run = _run_or_404(_period(month))
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Employee ID", "Name", "Department", "Designation", "Bank Account", "Basic Salary", "Allowances", "Payable Days",
                     "Present", "Late", "Leave", "Absent", "Unmarked", "Deductions", "Adjustment", "Net Pay", "Flags", "Notes"])
    for i in _items(run["id"]):
        writer.writerow([i["employee_code"], i["employee_name"], i["department"], i["designation"], i["bank_account"], i["basic_salary"],
                         i["allowances"], i["payable_days"], i["present_days"], i["late_days"], i["leave_days"], i["absent_days"],
                         i["unmarked_days"], i["deductions"], i["adjustment"], i["net_pay"], "; ".join(i["flags"]), i["notes"]])
    return StreamingResponse(iter(["﻿" + buffer.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="payroll_{month}.csv"'})
