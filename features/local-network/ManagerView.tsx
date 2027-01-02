"use client";

import React from "react";
import { Badge } from "@/components/ui/Badge";
import { Section, StatGrid } from "@/features/roles/workspace";
import { sumMoney } from "@/lib/finance/money";
import { placeOf } from "@/lib/local-hub/board";
import { labelOf } from "@/lib/local-hub/rules";
import { orderStatusLabel } from "@/lib/order-place";
import { formatCurrency } from "@/lib/utils";
import { useHub, useHubData } from "./hooks";

const SYNC = { PENDING: ["Waiting for the internet", "warning"], SYNCED: ["Online", "success"], REVIEW: ["Needs a decision", "danger"] } as const;

/** Every open order, and how much of it is confirmed online. Cash taken here is provisional until the cloud has it. */
export function ManagerView() {
  const { link } = useHub();
  const { value } = useHubData("setup", {});
  const { orders = [], tables = [] } = link.board ?? {};
  const currency = value?.setup?.till.restaurant.currency ?? "PKR";
  const money = (amount: number) => formatCurrency(amount, currency);
  const low = (value?.stock ?? []).filter((s) => s.available < s.minimum);
  return (
    <div className="space-y-5">
      <StatGrid stats={[
        { label: "Open orders", value: orders.length }, { label: "Tables taken", value: `${tables.filter((t) => t.status === "OCCUPIED").length} of ${tables.length}` },
        { label: "Provisional cash", value: money(link.cloud?.cash ?? 0) }, { label: "Waiting for the cloud", value: link.cloud?.pending ?? 0 },
      ]} />
      <Section title="Open orders" count={orders.length} empty="No open orders.">
        {[...orders].reverse().map((order) => (
          <li key={order.id} className="rounded-2xl border border-zinc-200 bg-white p-4 text-xs shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="text-sm font-bold text-zinc-900">{placeOf(order)} · {labelOf(order)}</h3><Badge variant={SYNC[order.sync][1]}>{SYNC[order.sync][0]}</Badge></div>
            <p className="mt-1 text-zinc-600">{orderStatusLabel(order.status, order.orderType)}{order.takenBy && ` · ${order.takenBy}`}{order.status === "APPROVED" && !Object.keys(order.received).length && " · not on the kitchen screen yet"}</p>
            <p className="mt-1 font-semibold text-zinc-900">{money(order.total)}{order.cloudPaid > 0 && ` · ${money(order.cloudPaid)} paid online`}{order.localPaid > 0 && ` · ${money(order.localPaid)} provisional cash`}{sumMoney([order.total, -order.cloudPaid, -order.localPaid]) > 0 && ` · ${money(sumMoney([order.total, -order.cloudPaid, -order.localPaid]))} open`}</p>
          </li>
        ))}
      </Section>
      {low.length > 0 && (
        <Section title="Running low (provisional)" count={low.length} empty="" layout="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {low.map((s) => <li key={s.id} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><strong>{s.name}</strong>: {s.available} {s.unit} left, minimum {s.minimum}</li>)}
        </Section>
      )}
    </div>
  );
}
