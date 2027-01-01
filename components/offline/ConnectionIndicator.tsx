"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { listOfflineRecords } from "@/lib/offline/store";
import { cn } from "@/lib/utils";

type ConnectionState = "ONLINE" | "SLOW" | "OFFLINE" | "SYNCING" | "ERROR";

const STATE_META: Record<
  ConnectionState,
  { label: string; dot: string; text: string }
> = {
  ONLINE: { label: "Online", dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
  SLOW: { label: "Slow", dot: "bg-amber-500", text: "text-amber-700 dark:text-amber-400" },
  OFFLINE: { label: "Offline", dot: "bg-orange-500", text: "text-orange-700 dark:text-orange-400" },
  SYNCING: { label: "Syncing", dot: "bg-sky-500 animate-pulse", text: "text-sky-700 dark:text-sky-400" },
  ERROR: { label: "Review", dot: "bg-rose-500", text: "text-rose-700 dark:text-rose-400" },
};

export function ConnectionIndicator() {
  const [state, setState] = useState<ConnectionState>("ONLINE");
  const [open, setOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastChecked, setLastChecked] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    const start = performance.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const res = await fetch("/api/health", {
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const ms = performance.now() - start;

      const records = await listOfflineRecords({});
      const pending = records.filter(
        (r) => r.status === "PENDING_SYNC" || r.status === "SYNC_FAILED" || r.status === "REQUIRES_REVIEW"
      );
      setPendingCount(pending.length);
      setLastChecked(new Date().toLocaleTimeString());

      if (!res.ok) {
        setState("ERROR");
      } else if (pending.some((r) => r.status === "REQUIRES_REVIEW" || r.status === "SYNC_FAILED")) {
        setState("ERROR");
      } else if (ms > 1500) {
        setState("SLOW");
      } else {
        setState("ONLINE");
      }
    } catch {
      setState("OFFLINE");
      setLastChecked(new Date().toLocaleTimeString());
    }
  }, []);

  useEffect(() => {
    // Register service worker safely in production browsers
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    ) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    void checkHealth();
    const interval = setInterval(() => void checkHealth(), 60_000);
    const onOnline = () => void checkHealth();
    const onOffline = () => setState("OFFLINE");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [checkHealth]);

  const meta = STATE_META[state];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Connection status: ${meta.label}`}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 text-[11px] font-semibold transition-colors hover:bg-zinc-50 cursor-pointer dark:border-zinc-800 dark:bg-zinc-900"
      >
        <span className={cn("h-2 w-2 rounded-full", meta.dot)} />
        <span className={cn("hidden sm:inline", meta.text)}>{meta.label}</span>
        {pendingCount > 0 && (
          <span className="rounded-full bg-amber-600 px-1.5 py-0.2 text-[9px] font-bold text-white">
            {pendingCount}
          </span>
        )}
      </button>

      {open && (
        <div
          onMouseLeave={() => setOpen(false)}
          className="absolute right-0 top-11 z-40 w-64 space-y-2.5 rounded-2xl border border-zinc-200 bg-white p-3.5 text-xs shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-bold">
              {state === "OFFLINE" ? (
                <WifiOff className="h-3.5 w-3.5 text-orange-500" />
              ) : (
                <Wifi className="h-3.5 w-3.5 text-emerald-500" />
              )}
              {meta.label}
            </span>
            <button
              type="button"
              onClick={() => void checkHealth()}
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 cursor-pointer"
              aria-label="Retry connection check"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-1 text-[11px] text-zinc-500">
            <p>Pending local items: <strong className="text-zinc-800 dark:text-zinc-200">{pendingCount}</strong></p>
            {lastChecked && <p>Last verified: {lastChecked}</p>}
          </div>
          <Link
            href="/dashboard/settings"
            onClick={() => setOpen(false)}
            className="block rounded-xl bg-zinc-900 py-2 text-center text-[11px] font-semibold text-white hover:bg-zinc-800"
          >
            Open Sync Center
          </Link>
        </div>
      )}
    </div>
  );
}
