"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";

const SHIFT_EVENT = "tableos-shift-updated";
const SHIFT_CHANNEL = "tableos-shift";

/** The signed-in staff member's open shift, with clock in/out. */
export function useStaffShift(enabled: boolean) {
  const { toast } = useToast();
  const [clockInAt, setClockInAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let latestRequest = 0;
    const load = () => {
      const request = ++latestRequest;
      fetch("/api/staff/shifts", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          // A slow, older response must not overwrite a newer one.
          if (data && request === latestRequest) {
            setClockInAt(data.activeShift?.clockInAt ?? null);
          }
        })
        .catch(() => {});
    };

    const otherTabs =
      "BroadcastChannel" in window ? new BroadcastChannel(SHIFT_CHANNEL) : null;
    const onChangedHere = () => {
      load();
      otherTabs?.postMessage(null);
    };
    // Also catches changes made on another device.
    const onTabVisible = () => document.visibilityState === "visible" && load();

    if (otherTabs) otherTabs.onmessage = load;
    window.addEventListener(SHIFT_EVENT, onChangedHere);
    document.addEventListener("visibilitychange", onTabVisible);
    load();

    return () => {
      latestRequest++;
      otherTabs?.close();
      window.removeEventListener(SHIFT_EVENT, onChangedHere);
      document.removeEventListener("visibilitychange", onTabVisible);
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
        window.dispatchEvent(new CustomEvent(SHIFT_EVENT));
        return;
      }
      setClockInAt(action === "CLOCK_IN" ? data.shift?.clockInAt ?? null : null);
      window.dispatchEvent(new CustomEvent(SHIFT_EVENT));
      toast({
        variant: "success",
        title: action === "CLOCK_IN" ? "Clocked In" : "Clocked Out",
      });
    } catch {
      toast({
        variant: "error",
        title: "Shift update failed",
        description: "Check your connection and try again.",
      });
      window.dispatchEvent(new CustomEvent(SHIFT_EVENT));
    } finally {
      setBusy(false);
    }
  };

  return { clockInAt, isClockedIn: clockInAt !== null, busy, toggle };
}
