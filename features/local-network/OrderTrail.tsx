"use client";

import React from "react";
import { Check, CircleDashed } from "lucide-react";
import { useQueue } from "@/features/sync/hooks";
import { cn } from "@/lib/utils";
import { useHub } from "./hooks";

/** How far an order really got. A step is ticked only when the one who did it said so. */
export function OrderTrail({ localReference }: { localReference: string }) {
  const { link } = useHub();
  const { sales } = useQueue();
  const sale = sales.find((s) => s.localReference === localReference);
  if (!sale) return null;
  const order = link.board?.orders.find((o) => o.id === sale.id);
  const received = order ? Object.values(order.received).length > 0 : false;
  const online = sale.status === "SYNCED";
  const steps: [string, boolean][] = [
    ["Saved on this device", true],
    ...(sale.hub || link.phase === "READY" ? [["Accepted by the Local Hub", sale.hub?.state === "ACCEPTED"] as [string, boolean]] : []),
    ...(sale.sale.draft && sale.hub ? [["Shown on the kitchen screen", received] as [string, boolean]] : []),
    [online ? `Online as ${sale.orderNumber ?? "recorded"}` : "Waiting for the internet", online],
  ];
  return (
    <ol role="status" className="mb-3 grid gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs">
      {steps.map(([label, done]) => (
        <li key={label} className={cn("flex items-center gap-2 font-semibold", done ? "text-emerald-700 dark:text-emerald-400" : "text-zinc-500")}>
          {done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : <CircleDashed className="h-3.5 w-3.5" aria-label="Not yet" />}{label}
        </li>
      ))}
    </ol>
  );
}
