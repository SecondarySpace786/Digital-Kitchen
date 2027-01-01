"use client";

import { escapeHtml } from "@/lib/pos/receipt";
import { AnimatedList } from "@/components/motion/AnimatedList";
import React, { useCallback, useEffect, useState } from "react";
import { Clock, Download, FileSpreadsheet, LogIn, LogOut, Timer } from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

interface ShiftRecord {
  id: string;
  userId?: string;
  userName?: string;
  userRole?: string;
  clockInAt: string;
  clockOutAt: string | null;
  totalMinutes: number;
  notes: string | null;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function StaffShiftsPanel() {
  const { toast } = useToast();
  const [activeShift, setActiveShift] = useState<ShiftRecord | null>(null);
  const [teamShifts, setTeamShifts] = useState<ShiftRecord[]>([]);
  const [myTodayMins, setMyTodayMins] = useState(0);
  const [myWeekMins, setMyWeekMins] = useState(0);
  const [toggling, setToggling] = useState(false);

  const loadShifts = useCallback(async () => {
    try {
      const res = await fetch("/api/staff/shifts", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setActiveShift(data.activeShift ?? null);
        setTeamShifts(data.teamShifts ?? []);
        setMyTodayMins(data.myTotalMinutesToday ?? 0);
        setMyWeekMins(data.myTotalMinutesWeek ?? 0);
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  useLiveData(TOPICS.shifts, loadShifts);

  useEffect(() => {
    let active = true;
    const fetchInitial = () => {
      fetch("/api/staff/shifts", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && data) {
            setActiveShift(data.activeShift ?? null);
            setTeamShifts(data.teamShifts ?? []);
            setMyTodayMins(data.myTotalMinutesToday ?? 0);
            setMyWeekMins(data.myTotalMinutesWeek ?? 0);
          }
        })
        .catch(() => {});
    };
    fetchInitial();
    const onShiftUpdated = () => void loadShifts();
    window.addEventListener("tableos-shift-updated", onShiftUpdated);
    window.addEventListener("tableos-staff-refresh", onShiftUpdated);
    return () => {
      active = false;
      window.removeEventListener("tableos-shift-updated", onShiftUpdated);
      window.removeEventListener("tableos-staff-refresh", onShiftUpdated);
    };
  }, [loadShifts]);

  const handleClockToggle = async () => {
    setToggling(true);
    const action = activeShift ? "CLOCK_OUT" : "CLOCK_IN";
    try {
      const res = await fetch("/api/staff/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not update shift",
          description: data?.error?.message ?? "Please try again.",
        });
        return;
      }
      await loadShifts();
      window.dispatchEvent(new CustomEvent("tableos-shift-updated"));
      toast({
        variant: "success",
        title: action === "CLOCK_IN" ? "Clocked In!" : "Clocked Out!",
        description:
          action === "CLOCK_IN"
            ? "Shift started and logged."
            : `Total worked: ${formatDuration(data.shift?.totalMinutes ?? 0)}`,
      });
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
            <Timer className="h-4.5 w-4.5 text-amber-600" />
            Staff Shift Clock-In / Clock-Out &amp; Working Hours
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            1-tap attendance tracking for waiters, kitchen staff, cashiers, and managers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={activeShift ? "outline" : "secondary"}
            isLoading={toggling}
            onClick={() => void handleClockToggle()}
            leftIcon={
              activeShift ? (
                <LogOut className="h-3.5 w-3.5 text-rose-600" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )
            }
          >
            {activeShift ? "1-Tap Clock Out" : "1-Tap Clock In"}
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5">
          <p className="text-[11px] font-medium text-zinc-500">Current Status</p>
          <div className="mt-1 flex items-center gap-2">
            <Badge variant={activeShift ? "success" : "neutral"}>
              {activeShift ? "On Shift" : "Off Duty"}
            </Badge>
            {activeShift && (
              <span className="text-xs text-zinc-600">
                since {new Date(activeShift.clockInAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5">
          <p className="text-[11px] font-medium text-zinc-500">My Hours Today</p>
          <p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-zinc-900">
            <Clock className="h-4 w-4 text-amber-600" />
            {formatDuration(myTodayMins)}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5">
          <p className="text-[11px] font-medium text-zinc-500">My Hours (Last 7 Days)</p>
          <p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-zinc-900">
            <Timer className="h-4 w-4 text-emerald-600" />
            {formatDuration(myWeekMins)}
          </p>
        </div>
      </div>

      {/* Team Shift Log */}
      {teamShifts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-200 py-6 text-center text-xs text-zinc-500">
          No shifts logged yet. Tap &ldquo;1-Tap Clock In&rdquo; to start your first shift.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200">
          <table className="w-full text-left text-[11px]">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-2.5 py-2">Staff Member</th>
                <th className="px-2.5 py-2">Role</th>
                <th className="px-2.5 py-2">Clock In</th>
                <th className="px-2.5 py-2">Clock Out</th>
                <th className="px-2.5 py-2">Total</th>
                <th className="px-2.5 py-2">Status</th>
              </tr>
            </thead>
            <AnimatedList as="tbody" className="motion-stagger divide-y divide-zinc-100">
              {teamShifts.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-50/60">
                  <td className="px-2.5 py-2 font-semibold text-zinc-900 whitespace-nowrap">
                    {s.userName ?? "Staff"}
                  </td>
                  <td className="px-2.5 py-2">
                    <Badge variant="neutral" className="text-[10px] px-1.5 py-0">
                      {s.userRole ?? "STAFF"}
                    </Badge>
                  </td>
                  <td className="px-2.5 py-2 text-zinc-600 whitespace-nowrap">
                    {new Date(s.clockInAt).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-2.5 py-2 text-zinc-600 whitespace-nowrap">
                    {s.clockOutAt
                      ? new Date(s.clockOutAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </td>
                  <td className="px-2.5 py-2 font-bold text-zinc-900 whitespace-nowrap">
                    {formatDuration(s.totalMinutes)}
                  </td>
                  <td className="px-2.5 py-2">
                    <Badge
                      variant={s.clockOutAt ? "neutral" : "success"}
                      className="text-[10px] px-1.5 py-0"
                    >
                      {s.clockOutAt ? "Completed" : "On Shift"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </AnimatedList>
          </table>
        </div>
      )}

      {teamShifts.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-100 pt-3">
          <Button
            size="sm"
            variant="outline"
            leftIcon={<FileSpreadsheet className="h-3.5 w-3.5" />}
            onClick={() => {
              const header = ["Staff Member", "Role", "Clock In", "Clock Out", "Total Hours", "Status"];
              const rows = teamShifts.map((s) => [
                s.userName ?? "Staff",
                s.userRole ?? "STAFF",
                new Date(s.clockInAt).toLocaleString(),
                s.clockOutAt ? new Date(s.clockOutAt).toLocaleString() : "Active",
                formatDuration(s.totalMinutes),
                s.clockOutAt ? "Completed" : "On Shift",
              ]);
              const csv = [header, ...rows]
                .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
                .join("\n");
              const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `staff-shift-report-${new Date().toISOString().slice(0, 10)}.csv`;
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download Report (Excel/CSV)
          </Button>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={() => {
              const win = window.open("", "_blank", "width=760,height=640");
              if (!win) return;
              const rowsHtml = teamShifts
                .map(
                  (s) =>
                    `<tr><td>${escapeHtml(s.userName ?? "Staff")}</td><td>${escapeHtml(s.userRole ?? "STAFF")}</td><td>${new Date(s.clockInAt).toLocaleString()}</td><td>${s.clockOutAt ? new Date(s.clockOutAt).toLocaleString() : "Active"}</td><td>${formatDuration(s.totalMinutes)}</td><td>${s.clockOutAt ? "Completed" : "On Shift"}</td></tr>`
                )
                .join("");
              win.document.write(`<!doctype html><html><head><title>Staff Shift Report</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#18181b}h1{font-size:18px;margin-bottom:4px}p{font-size:12px;color:#52525b;margin-bottom:16px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #e4e4e7;padding:8px;text-align:left}th{background:#f4f4f5}</style></head><body><h1>Staff Attendance &amp; Shift Report</h1><p>Generated ${new Date().toLocaleString()}</p><table><thead><tr><th>Staff Member</th><th>Role</th><th>Clock In</th><th>Clock Out</th><th>Total</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
              win.document.close();
            }}
          >
            Download Report (PDF)
          </Button>
        </div>
      )}
    </div>
  );
}
