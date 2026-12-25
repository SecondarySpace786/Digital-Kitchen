"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";

const SHIFT_EVENT = "tableos-shift-updated";

/** The signed-in staff member's open shift, with clock in/out. */
export function useStaffShift(enabled: boolean) {
  const { toast } = useToast();
  const [clockInAt, setClockInAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = () => {
      fetch("/api/staff/shifts", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && data) setClockInAt(data.activeShift?.clockInAt ?? null);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener(SHIFT_EVENT, load);
    return () => {
      active = false;
      window.removeEventListener(SHIFT_EVENT, load);
    };
  }, [enabled]);

  const toggle = async () => {
    if (busy || !enabled) return;
    setBusy(true);
    const action = clockInAt ? "CLOCK_OUT" : "CLOCK_IN";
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
          description: data?.error?.message ?? "Could not update shift.",
        });
        return;
      }
      setClockInAt(action === "CLOCK_IN" ? data.shift?.clockInAt ?? null : null);
      window.dispatchEvent(new CustomEvent(SHIFT_EVENT));
      toast({
        variant: "success",
        title: action === "CLOCK_IN" ? "Clocked In" : "Clocked Out",
      });
    } finally {
      setBusy(false);
    }
  };

  return { isClockedIn: clockInAt !== null, busy, toggle };
}
