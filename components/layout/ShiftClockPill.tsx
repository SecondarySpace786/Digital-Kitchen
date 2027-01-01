"use client";

import React, { useEffect, useState } from "react";
import { Clock, LogIn, LogOut } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

interface ActiveShift {
  id: string;
  clockInAt: string;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** The running shift, null when off shift, or undefined when it could not be read. */
async function loadActiveShift(): Promise<ActiveShift | null | undefined> {
  try {
    const res = await fetch("/api/staff/shifts", { cache: "no-store" });
    return res.ok ? ((await res.json()).activeShift ?? null) : undefined;
  } catch {
    return undefined;
  }
}

export function ShiftClockPill({ disabled }: { disabled?: boolean }) {
  const { toast } = useToast();
  const [activeShift, setActiveShift] = useState<ActiveShift | null>(null);
  const [loading, setLoading] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (disabled) return;
    let active = true;
    const refresh = () =>
      void loadActiveShift().then((shift) => {
        if (active && shift !== undefined) setActiveShift(shift);
      });
    refresh();

    window.addEventListener("tableos-shift-updated", refresh);
    const tick = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      active = false;
      window.removeEventListener("tableos-shift-updated", refresh);
      clearInterval(tick);
    };
  }, [disabled]);

  if (disabled) return null;

  const elapsedMinutes = activeShift
    ? Math.max(
        0,
        Math.floor((nowMs - new Date(activeShift.clockInAt).getTime()) / 60000)
      )
    : 0;

  const handleToggle = async () => {
    if (loading) return;
    setLoading(true);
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
          title: "Shift update failed",
          description: data?.error?.message ?? "Could not update shift status.",
        });
        return;
      }

      if (action === "CLOCK_IN") {
        setActiveShift(data.shift);
        toast({
          variant: "success",
          title: "Clocked In",
          description: "Your shift timer is now running.",
        });
      } else {
        setActiveShift(null);
        toast({
          variant: "success",
          title: "Clocked Out",
          description: `Logged ${formatDuration(data.shift?.totalMinutes ?? 0)} for this shift.`,
        });
      }
      window.dispatchEvent(new CustomEvent("tableos-shift-updated"));
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to update shift right now.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleToggle()}
      disabled={loading}
      title={
        activeShift
          ? `On Shift since ${new Date(activeShift.clockInAt).toLocaleTimeString()} — Click to Clock Out`
          : "Click to Clock In for your shift"
      }
      className={
        activeShift
          ? "inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-60"
          : "inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 transition-colors cursor-pointer disabled:opacity-60"
      }
    >
      {activeShift ? (
        <>
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <Clock className="h-3.5 w-3.5 text-emerald-700 hidden sm:inline" />
          <span className="hidden sm:inline">{formatDuration(elapsedMinutes)}</span>
          <LogOut className="h-3.5 w-3.5 text-emerald-700" />
          <span className="hidden md:inline">Clock Out</span>
        </>
      ) : (
        <>
          <LogIn className="h-3.5 w-3.5 text-amber-600" />
          <span>Clock In</span>
        </>
      )}
    </button>
  );
}
