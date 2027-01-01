"use client";

import React from "react";
import Link from "next/link";
import { isWaiting } from "@/lib/offline/records";
import { cn } from "@/lib/utils";
import { REACH } from "./ConnectionBadge";
import { useConnection, useQueue } from "./hooks";

/** The connection as the server proves it, and how much on this device the server does not have yet. */
export function ConnectionIndicator() {
  const { reach, reachable } = useConnection();
  const { sales, unreadable, error } = useQueue();
  const waiting = sales.filter(isWaiting);
  const problems = waiting.filter((s) => s.status === "REVIEW" || s.status === "FAILED").length + unreadable;
  const { label, help, dot, tone } = REACH[reach];
  const count = waiting.length + unreadable;
  const text = problems ? "Needs review" : label;
  const details = [help, count > 0 && `${count} on this device not sent.`, problems > 0 && `${problems} need a decision.`, error].filter(Boolean).join(" ");
  const className = cn("inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 text-[11px] font-semibold hover:bg-zinc-50", problems ? "text-rose-700" : tone);
  const content = (
    <>
      <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", problems ? "bg-rose-500" : dot)} />
      <span className="hidden sm:inline">{text}</span>
      {count > 0 && <span className="rounded-full bg-amber-600 px-1.5 text-[10px] font-bold text-white">{count}</span>}
    </>
  );
  // Without a connection only a full page load reaches the copy on this device.
  return reachable
    ? <Link href="/dashboard/sync" role="status" aria-label={`${text}. Open the Sync Center`} title={details} className={className}>{content}</Link>
    : <a href="/offline" role="status" aria-label={`${text}. Open the sales on this device`} title={details} className={className}>{content}</a>;
}
