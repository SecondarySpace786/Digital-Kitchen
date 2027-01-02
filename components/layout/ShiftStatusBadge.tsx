"use client";

import React, { useEffect, useState } from "react";
import { elapsedMinutes, formatShiftDuration, MINUTE_MS } from "@/lib/shift-duration";
import { cn } from "@/lib/utils";

/** Re-renders each time another full minute of the shift passes. */
function useElapsedMinutes(startedAt: string, running: boolean) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      const intoMinute = Math.max(0, current - Date.parse(startedAt)) % MINUTE_MS;
      timer = window.setTimeout(tick, MINUTE_MS - intoMinute);
    };
    timer = window.setTimeout(tick, 0);
    // Timers stall while a device sleeps, so catch up when the tab returns.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [startedAt, running]);

  return elapsedMinutes(startedAt, now);
}

function Badge({ startedAt, visible }: { startedAt: string; visible: boolean }) {
  const minutes = useElapsedMinutes(startedAt, visible);

  return (
    <span
      title={`On shift since ${new Date(startedAt).toLocaleString()}`}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
        "transition-[opacity,scale,display] transition-discrete duration-200 starting:scale-95 starting:opacity-0",
        !visible && "hidden scale-95 opacity-0"
      )}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      <span className="tabular-nums max-[374px]:sr-only">
        <span className="sr-only sm:not-sr-only">On shift · </span>
        {formatShiftDuration(minutes)}
      </span>
    </span>
  );
}

export function ShiftStatusBadge({ clockInAt }: { clockInAt: string | null }) {
  // The last shift is remembered so the badge can fade out with its content.
  const [shownSince, setShownSince] = useState(clockInAt);
  if (clockInAt && clockInAt !== shownSince) setShownSince(clockInAt);

  if (!shownSince) return null;

  return <Badge key={shownSince} startedAt={shownSince} visible={clockInAt !== null} />;
}
