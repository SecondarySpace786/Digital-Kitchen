"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Eye,
  FileText,
  Megaphone,
  Plus,
  Printer,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import {
  buildDocumentUrl,
  DocumentPreviewModal,
} from "@/features/staff/EmployeeDocumentsField";
import { describeSchedule, type EmployeeDocument } from "@/lib/employee";
import { formatMinutesAsHours } from "@/lib/workforce-calc";
import { cn, formatCurrency, formatRelativeTime } from "@/lib/utils";
import type { getWorkforceDashboardData } from "@/services/workforce.service";

export type WorkforceData = Awaited<ReturnType<typeof getWorkforceDashboardData>>;
type WorkforceEmployee = WorkforceData["employees"][number];
type PaidEmployee = WorkforceEmployee & { payroll: NonNullable<WorkforceEmployee["payroll"]> };

export function WorkforceHub({
  initialData,
  section = "overview",
}: {
  initialData: WorkforceData;
  section?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [payslipEmp, setPayslipEmp] = useState<PaidEmployee | null>(null);
  const [previewDoc, setPreviewDoc] = useState<EmployeeDocument | null>(null);
  const [entryText, setEntryText] = useState("");
  const [posting, setPosting] = useState(false);

  const currency = data.restaurant.currency;
  const labourCost = data.kpis.monthlyLabourCost;

  const refresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/workforce", { cache: "no-store" });
      if (res.ok) {
        setData((await res.json()) as WorkforceData);
      }
      router.refresh();
    } finally {
      setRefreshing(false);
    }
  };

  const exportCsv = (filename: string, headers: string[], rows: string[][]) => {
    const csv = [
      headers.join(","),
      ...rows.map((r) =>
        r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast({ variant: "success", title: `Exported ${filename}` });
  };

  const submitEntry = async (entityType: "Announcement" | "Task" | "Leave") => {
    if (!entryText.trim()) return;
    setPosting(true);
    try {
      const res = await fetch("/api/workforce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, action: entryText.trim() }),
      });
      if (!res.ok) {
        toast({ variant: "error", title: `Could not add ${entityType.toLowerCase()}` });
        return;
      }
      setEntryText("");
      toast({ variant: "success", title: `${entityType} posted` });
      await refresh();
    } finally {
      setPosting(false);
    }
  };

  // OVERVIEW
  if (section === "overview") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-zinc-900">
              Workforce &amp; HR Overview
            </h2>
            <p className="text-xs text-zinc-500">
              {data.restaurant.name} · Live attendance, schedules, payroll &amp; employee documents
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={refreshing}
              onClick={() => void refresh()}
              leftIcon={
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
              }
            >
              Refresh
            </Button>
            <Link
              href="/dashboard/staff"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Team &amp; Roles
            </Link>
            {labourCost !== null && (
              <Link
                href="/dashboard/workforce/payroll"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <Wallet className="h-3.5 w-3.5 text-amber-400" />
                Process Payroll
              </Link>
            )}
          </div>
        </div>

        {/* Primary KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <DashboardCard
            title="Total Employees"
            value={data.kpis.totalEmployees}
            subtitle={`${data.roleDistribution.length} active roles`}
            icon={<Users className="h-5 w-5" />}
          />
          <DashboardCard
            title="Currently On Shift"
            value={data.kpis.onShiftNow}
            subtitle="Live active clock-ins"
            icon={<Clock className="h-5 w-5" />}
          />
          <DashboardCard
            title="Present Today"
            value={data.kpis.presentToday}
            subtitle={`${data.kpis.overtimeHours30d}h overtime (30d)`}
            icon={<UserCheck className="h-5 w-5" />}
          />
          <DashboardCard
            title="Absent / Off Today"
            value={data.kpis.absentToday}
            subtitle={`${data.kpis.missingCvCount} missing CV(s)`}
            icon={<UserX className="h-5 w-5" />}
          />
        </div>

        {/* Secondary Financial & HR Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {labourCost !== null && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Est. Monthly Payroll
              </p>
              <p className="mt-1 text-xl font-extrabold text-zinc-900">
                {formatCurrency(labourCost, currency)}
              </p>
            </div>
          )}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Overtime (Last 30 Days)
            </p>
            <p className="mt-1 text-xl font-extrabold text-amber-700">
              {data.kpis.overtimeHours30d} hrs
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Uploaded HR Documents
            </p>
            <p className="mt-1 text-xl font-extrabold text-emerald-700">
              {data.kpis.documentsUploaded} files
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Live Team Roster */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900">Live Team</h3>
              <Link
                href="/dashboard/workforce/attendance"
                className="text-xs font-semibold text-amber-700 hover:underline"
              >
                Full Attendance →
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="py-2 pr-3">Employee</th>
                    <th className="py-2 px-3">Role</th>
                    <th className="py-2 px-3">Assignment</th>
                    <th className="py-2 pl-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.employees.slice(0, 12).map((e) => (
                    <tr key={e.id}>
                      <td className="py-2.5 pr-3 font-semibold text-zinc-900">
                        {e.name}{" "}
                        <span className="font-mono text-[10px] text-zinc-400">
                          {e.employeeCode}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-zinc-600">{e.roleLabel}</td>
                      <td className="py-2.5 px-3 text-zinc-500">{e.assignment}</td>
                      <td className="py-2.5 pl-3 text-right">
                        <Badge variant={e.onShift ? "success" : "neutral"} className="text-[10px]">
                          {e.onShift ? "On Shift" : e.presentToday ? "Completed" : "Off Shift"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Role Distribution */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-zinc-900">
              Department &amp; Role Distribution
            </h3>
            <div className="space-y-2.5 text-xs">
              {data.roleDistribution.map((r) => {
                const pct = Math.round(
                  (r.count / Math.max(1, data.kpis.totalEmployees)) * 100
                );
                return (
                  <div key={r.role} className="space-y-1">
                    <div className="flex justify-between font-medium text-zinc-700">
                      <span>{r.role}</span>
                      <span className="font-bold text-zinc-900">{r.count}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className="h-full rounded-full bg-amber-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ATTENDANCE
  if (section === "attendance") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">
              Attendance &amp; Shift Logs (30 Days)
            </h2>
            <p className="text-xs text-zinc-500">
              Live clock-in, clock-out, and shift durations.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={() =>
              exportCsv(
                "workforce-attendance.csv",
                ["Employee", "ID", "Role", "Clock In", "Clock Out", "Duration", "Status"],
                data.shifts.map((s) => [
                  s.userName,
                  s.employeeCode,
                  s.userRole,
                  new Date(s.clockInAt).toLocaleString(),
                  s.clockOutAt ? new Date(s.clockOutAt).toLocaleString() : "Active",
                  formatMinutesAsHours(s.durationMinutes),
                  s.status,
                ])
              )
            }
          >
            Export CSV
          </Button>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Clock In</th>
                <th className="px-4 py-3">Clock Out</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {data.shifts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-400">
                    No shifts logged in the last 30 days.
                  </td>
                </tr>
              ) : (
                data.shifts.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-semibold text-zinc-900">
                      {s.userName}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-600">{s.userRole}</td>
                    <td className="px-4 py-2.5 text-zinc-600">
                      {new Date(s.clockInAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-600">
                      {s.clockOutAt ? new Date(s.clockOutAt).toLocaleString() : "—"}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-zinc-900">
                      {formatMinutesAsHours(s.durationMinutes)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Badge variant={s.status === "ON_SHIFT" ? "success" : "neutral"}>
                        {s.status === "ON_SHIFT" ? "On Shift" : "Completed"}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // DUTY SCHEDULE
  if (section === "schedule") {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">
            Duty Schedule &amp; Shifts
          </h2>
          <p className="text-xs text-zinc-500">
            Assigned weekly shifts per employee. Edit schedules inside Team &amp; Roles.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.employees.map((e) => (
            <div
              key={e.id}
              className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-zinc-900">{e.name}</p>
                  <p className="text-[11px] text-zinc-500">
                    {e.roleLabel} · {e.employeeCode}
                  </p>
                </div>
                <CalendarDays className="h-4 w-4 text-amber-600" />
              </div>
              <p className="rounded-xl bg-zinc-50 px-3 py-2 font-medium text-zinc-800">
                {describeSchedule(e.schedule)}
              </p>
              <p className="text-[11px] text-zinc-500">Area: {e.assignment}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // PAYROLL
  if (section === "payroll") {
    const payableEmployees = data.employees.filter(
      (e): e is PaidEmployee => e.isActive && e.role !== "OWNER" && !!e.payroll
    );
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">
              Payroll &amp; Payslips
            </h2>
            <p className="text-xs text-zinc-500">
              Deterministic monthly salary calculation including logged overtime (1.5× hourly rate).
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={() =>
              exportCsv(
                "monthly-payroll.csv",
                ["Employee", "ID", "Role", "Basic Salary", "Overtime Pay", "Deductions", "Net Payable"],
                payableEmployees.map((e) => [
                  e.name,
                  e.employeeCode,
                  e.roleLabel,
                  String(e.payroll.basicSalary),
                  String(e.payroll.overtimePay),
                  String(e.payroll.totalDeductions),
                  String(e.payroll.netSalary),
                ])
              )
            }
          >
            Export Payroll CSV
          </Button>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Basic</th>
                <th className="px-4 py-3">Overtime (30d)</th>
                <th className="px-4 py-3">Deductions</th>
                <th className="px-4 py-3">Net Payable</th>
                <th className="px-4 py-3 text-right">Payslip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {payableEmployees.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5 font-semibold text-zinc-900">
                    {e.name}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-600">{e.roleLabel}</td>
                  <td className="px-4 py-2.5">
                    {formatCurrency(e.payroll.basicSalary, currency)}
                  </td>
                  <td className="px-4 py-2.5 text-amber-700 font-medium">
                    +{formatCurrency(e.payroll.overtimePay, currency)} (
                    {formatMinutesAsHours(e.overtimeMinutes30d)})
                  </td>
                  <td className="px-4 py-2.5 text-rose-600">
                    -{formatCurrency(e.payroll.totalDeductions, currency)}
                  </td>
                  <td className="px-4 py-2.5 font-extrabold text-emerald-700">
                    {formatCurrency(e.payroll.netSalary, currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPayslipEmp(e)}
                      leftIcon={<DollarSign className="h-3.5 w-3.5" />}
                    >
                      Payslip
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {payslipEmp && (
          <Modal
            open
            size="md"
            onClose={() => setPayslipEmp(null)}
            title={`Payslip · ${payslipEmp.name}`}
            description={`${payslipEmp.roleLabel} · ${payslipEmp.employeeCode}`}
            footer={
              <>
                <Button variant="outline" onClick={() => setPayslipEmp(null)}>
                  Close
                </Button>
                <Button
                  variant="secondary"
                  leftIcon={<Printer className="h-4 w-4" />}
                  onClick={() => window.print()}
                >
                  Print Payslip
                </Button>
              </>
            }
          >
            <div className="space-y-2 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/70 p-4 text-xs">
              <div className="flex justify-between">
                <span>Restaurant</span>
                <strong>{data.restaurant.name}</strong>
              </div>
              <div className="flex justify-between">
                <span>Basic Monthly Salary</span>
                <span>{formatCurrency(payslipEmp.payroll.basicSalary, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Daily Rate / Hourly Rate</span>
                <span>
                  {formatCurrency(payslipEmp.payroll.dailyRate, currency)} /{" "}
                  {formatCurrency(payslipEmp.payroll.hourlyRate, currency)}
                </span>
              </div>
              <div className="flex justify-between text-amber-800">
                <span>Overtime Pay ({formatMinutesAsHours(payslipEmp.overtimeMinutes30d)})</span>
                <span>+{formatCurrency(payslipEmp.payroll.overtimePay, currency)}</span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span>Total Deductions</span>
                <span>-{formatCurrency(payslipEmp.payroll.totalDeductions, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-zinc-300 pt-2 text-sm font-extrabold text-emerald-800">
                <span>Net Payable</span>
                <span>{formatCurrency(payslipEmp.payroll.netSalary, currency)}</span>
              </div>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  // DOCUMENTS VAULT
  if (section === "documents") {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">
            Employee Documents Vault
          </h2>
          <p className="text-xs text-zinc-500">
            Authenticated, tenant-isolated CVs, certificates, and contracts across your team.
          </p>
        </div>

        {data.documents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center text-xs text-zinc-500">
            No employee documents uploaded yet. Upload CVs from Team &amp; Roles.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-zinc-900">
                      {doc.originalName}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500">
                      {doc.employeeName} · {doc.label}
                    </p>
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href={buildDocumentUrl(doc, "attachment")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 hover:bg-zinc-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {previewDoc && (
          <DocumentPreviewModal
            doc={previewDoc}
            onClose={() => setPreviewDoc(null)}
          />
        )}
      </div>
    );
  }

  // TASKS / LEAVE / ANNOUNCEMENTS (backed by StaffActivityLog persistence)
  const entityMap: Record<string, "Task" | "Leave" | "Announcement"> = {
    tasks: "Task",
    leave: "Leave",
    announcements: "Announcement",
  };
  const activeEntity = entityMap[section] ?? "Announcement";
  const filteredLogs = data.recentLogs.filter((l) => l.entityType === activeEntity);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-900">
          <Megaphone className="h-4.5 w-4.5 text-amber-600" />
          {activeEntity === "Task"
            ? "Staff Tasks & Operational Checklists"
            : activeEntity === "Leave"
              ? "Leave Requests & Time Off"
              : "Team Announcements"}
        </h2>
        <p className="text-xs text-zinc-500">
          Persisted directly to your restaurant&apos;s audit log.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitEntry(activeEntity);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <input
          type="text"
          value={entryText}
          onChange={(e) => setEntryText(e.target.value)}
          placeholder={
            activeEntity === "Task"
              ? "Assign a new staff task (e.g. Sanitize VIP Hall before 6 PM)..."
              : activeEntity === "Leave"
                ? "Log a leave request (e.g. Ahmed - Casual leave Dec 30)..."
                : "Post an announcement to the team..."
          }
          className="h-10 flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs outline-none focus:border-amber-500"
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          isLoading={posting}
          leftIcon={<Plus className="h-3.5 w-3.5" />}
        >
          Post {activeEntity}
        </Button>
      </form>

      <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white">
        {filteredLogs.length === 0 ? (
          <p className="p-8 text-center text-xs text-zinc-400">
            No {activeEntity.toLowerCase()} entries yet.
          </p>
        ) : (
          filteredLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="font-semibold text-zinc-900">{log.action}</span>
                <Badge variant="neutral" className="text-[10px]">
                  {log.userName}
                </Badge>
              </div>
              <span className="text-[11px] text-zinc-400">
                {formatRelativeTime(log.createdAt)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
