"use client";

import React from "react";
import type { Pause } from "@/lib/offline/engine";
import { formatCurrency } from "@/lib/utils";

/** One line that says where sales go right now. Nothing is shown while everything is normal. */
export function TillNotice({ viaHub, local, copied, reachable, ready, age, waiting, cash, currency, storageError, pause }: {
  viaHub: boolean; local: boolean; copied: boolean; reachable: boolean; ready: boolean; age: { hours: number; old: boolean; expired: boolean }; waiting: number; cash: number; currency: string; storageError: string; pause: Pause;
}) {
  const queue = waiting > 0 && `${waiting} ${waiting === 1 ? "sale waits" : "sales wait"} on this device${cash ? `, with ${formatCurrency(cash, currency)} provisional cash` : ""}.`;
  const text = storageError ? `Sales cannot be saved on this device: ${storageError}`
    : reachable && waiting > 0 && pause === "SIGNED_OUT" ? "The connection is back, but your session ended. Sign in to send these sales. They are safe here."
    : reachable && waiting > 0 && pause === "OTHER_ACCOUNT" ? "These sales were taken by someone else. They, or a supervisor, must sign in here to send them."
    : reachable && waiting > 0 && pause === "OTHER_BRANCH" ? "You cannot open the branch where these sales were taken. Somebody who works there must sign in here to send them. They are safe here."
    : copied && reachable ? "The connection is back."
    : local && !ready ? "No connection. Selling without one is not switched on for this restaurant yet, so the cart waits here."
    : local && age.expired ? "No connection, and the saved menu is more than three days old. Connect once to sell again."
    : viaHub ? `The internet is away. The Local Hub passes orders to the kitchen and the other devices. Cash only.${age.old ? ` The menu was saved ${Math.round(age.hours)} hours ago: check the prices.` : ""}`
    : local ? `No connection. You can sell for cash, and the kitchen gets paper tickets.${age.old ? ` The menu was saved ${Math.round(age.hours)} hours ago: check the prices.` : ""}`
    : "";
  if (!text && !queue) return null;
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
      <span>{[text, queue].filter(Boolean).join(" ")}</span>
      {/* Plain links: these pages must also open when the server cannot be asked for them. */}
      {reachable && waiting > 0 && pause === "SIGNED_OUT" && <a href="/login" className="underline">Sign in</a>}
      {copied && reachable && pause !== "SIGNED_OUT" && <a href="/dashboard/pos" className="underline">Open the live till</a>}
      {waiting > 0 && <a href={local ? "/offline" : "/dashboard/sync"} className="underline">See them</a>}
    </div>
  );
}
