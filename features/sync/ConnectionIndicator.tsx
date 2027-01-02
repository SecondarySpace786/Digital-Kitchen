"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useHub, useMode } from "@/features/local-network/hooks";
import { LIGHTS, summary } from "@/features/local-network/status";
import { sumMoney } from "@/lib/finance/money";
import { nudgeHub, retryHub } from "@/lib/local-hub/browser";
import { checkConnection } from "@/lib/offline/connection";
import { isWaiting } from "@/lib/offline/records";
import { cn } from "@/lib/utils";
import { REACH } from "./ConnectionBadge";
import { useConnection, useQueue, useSyncState } from "./hooks";

const time = (value: string | number | null | undefined) => (value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Not yet");

/** One light for the cloud, the Local Hub and this device together. A click shows each of them. */
export function ConnectionIndicator() {
  const { reach, reachable, lastOkAt } = useConnection();
  const { sales, unreadable, error } = useQueue();
  const { running, lastSyncAt } = useSyncState();
  const { link, known } = useHub();
  const mode = useMode();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const waiting = sales.filter(isWaiting);
  // What the Hub accepted is counted there, so nothing appears twice.
  const here = waiting.filter((s) => s.hub?.state !== "ACCEPTED" || link.phase !== "READY");
  const problems = here.filter((s) => s.status === "REVIEW" || s.status === "FAILED").length + unreadable;
  const { light, label, help } = summary({ reach, mode, link, waitingHere: here.length, problems, syncing: running });
  const cloud = link.phase === "READY" ? link.cloud : null;
  const count = here.length + unreadable + (cloud?.pending ?? 0) + (cloud?.review ?? 0);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", escape); };
  }, [open]);

  const check = async () => {
    setChecking(true);
    retryHub();
    nudgeHub();
    await checkConnection().finally(() => setChecking(false));
  };
  const kitchens = link.board ? new Set(link.board.orders.flatMap((o) => Object.keys(o.received))).size : 0;
  const facts: [string, string][] = [
    ["Cloud", reach === "ONLINE" ? "Online" : REACH[reach].label],
    ["Local Hub", !known?.paired ? "Not used on this device" : link.phase === "READY" ? "Connected" : link.phase === "PENDING" ? "Waits for approval" : link.phase === "CONNECTING" ? "Connecting" : "Not reachable"],
    ...(link.phase === "READY" ? [["Kitchen", kitchens ? "Receives tickets" : "No ticket confirmed yet"] as [string, string]] : []),
    ["Waiting for the cloud", String(here.length + (cloud?.pending ?? 0))],
    ["Provisional cash", sumMoney([...here.map((s) => s.cash), cloud?.cash ?? 0]).toLocaleString()],
    ["Last answer from the cloud", time(Math.max(lastOkAt ?? 0, lastSyncAt ?? 0, Date.parse(cloud?.lastSyncAt ?? "") || 0) || null)],
    ...(link.responseMs !== null ? [["Hub response time", `${Math.round(link.responseMs)} ms`] as [string, string]] : []),
  ];
  const action = "inline-flex h-9 flex-1 items-center justify-center rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50";

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} aria-label={`${label}. ${help} Show details`} title={[help, error].filter(Boolean).join(" ")}
        className={cn("inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 text-[11px] font-semibold hover:bg-zinc-50", LIGHTS[light].text)}>
        <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", LIGHTS[light].dot)} />
        <span role="status" className="hidden sm:inline">{label}</span>
        {count > 0 && <span className="rounded-full bg-amber-600 px-1.5 text-[10px] font-bold text-white">{count}</span>}
      </button>
      {open && (
        <div id={id} role="dialog" aria-label="Connection details" className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-zinc-200 bg-white p-4 text-xs text-zinc-700 shadow-lg sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-80">
          <p className={cn("text-sm font-bold", LIGHTS[light].text)}>{label}</p>
          <p className="mt-0.5 text-zinc-600">{help}</p>
          {error && <p className="mt-1 font-semibold text-rose-700 dark:text-rose-400">{error}</p>}
          <dl className="my-3 divide-y divide-zinc-100 border-y border-zinc-100">
            {facts.map(([name, value]) => <div key={name} className="flex justify-between gap-3 py-1.5"><dt className="text-zinc-500">{name}</dt><dd className="text-right font-semibold text-zinc-900">{value}</dd></div>)}
          </dl>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" isLoading={checking} onClick={() => void check()} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>Check again</Button>
            {/* Without a connection only a full page load reaches the copy on this device. */}
            {reachable ? <Link href="/dashboard/sync" className={action} onClick={() => setOpen(false)}>Open Sync Center</Link> : <a href="/offline" className={action}>Open Sync Center</a>}
          </div>
        </div>
      )}
    </div>
  );
}
