"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Clock, LogIn, LogOut, RefreshCw, Timer } from "lucide-react";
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
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  const loadShifts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/staff/shifts", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setActiveShift(data.activeShift ?? null);
        setTeamShifts(data.teamShifts ?? []);
        setMyTodayMins(data.myTotalMinutesToday ?? 0);
        setMyWeekMins(data.myTotalMinutesWeek ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShifts();
    const onShiftUpdated = () => void loadShifts();
    window.addEventListener("tableos-shift-updated", onShiftUpdated);
    return () => {
      window.removeEventListener("tableos-shift-updated", onShiftUpdated);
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
            variant="outline"
            isLoading={loading}
            onClick={() => void loadShifts()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Refresh
          </Button>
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
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-3.5 py-2.5">Staff Member</th>
                <th className="px-3.5 py-2.5">Role</th>
                <th className="px-3.5 py-2.5">Clock In</th>
                <th className="px-3.5 py-2.5">Clock Out</th>
                <th className="px-3.5 py-2.5">Total Hours</th>
                <th className="px-3.5 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {teamShifts.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-50/60">
                  <td className="px-3.5 py-2.5 font-semibold text-zinc-900">
                    {s.userName ?? "Staff"}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <Badge variant="neutral">{s.userRole ?? "STAFF"}</Badge>
                  </td>
                  <td className="px-3.5 py-2.5 text-zinc-600">
                    {new Date(s.clockInAt).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-3.5 py-2.5 text-zinc-600">
                    {s.clockOutAt
                      ? new Date(s.clockOutAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </td>
                  <td className="px-3.5 py-2.5 font-bold text-zinc-900">
                    {formatDuration(s.totalMinutes)}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <Badge variant={s.clockOutAt ? "neutral" : "success"}>
                      {s.clockOutAt ? "Completed" : "On Shift"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
