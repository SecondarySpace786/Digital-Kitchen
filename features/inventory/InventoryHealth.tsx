"use client";

import React from "react";
import Link from "next/link";
import { formatCurrency } from "@/lib/utils";
import type { inventoryOverview } from "@/services/inventory/reports.service";
import { useResource } from "./useResource";

/** A compact strip on the owner's overview. Stays hidden until inventory is in use. */
export function InventoryHealth({ currency }: { currency: string }) {
  const { data } = useResource<Awaited<ReturnType<typeof inventoryOverview>>>("overview");
  if (!data?.stats.ingredients) return null;
  const { stats } = data;
  const figures: [string, string | number, string][] = [
    ["Low stock", stats.low, "/ingredients?status=Low+Stock"],
    ["Out of stock", stats.out, "/ingredients?status=Out+of+Stock"],
    ["Expiring soon", stats.expiring, "/expiry"],
    ...(stats.value === null ? [] : [
      ["Today's wastage", formatCurrency(stats.wastageToday ?? 0, currency), "/wastage"] as [string, string, string],
      ["Inventory value", formatCurrency(stats.value, currency), "/ingredients"] as [string, string, string],
    ]),
  ];
  return (
    <section className="motion-enter rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-zinc-900">Inventory Health</h2>
        <Link href="/dashboard/inventory" className="text-xs font-semibold text-amber-700 hover:underline">View Inventory</Link>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {figures.map(([title, value, href]) => (
          <Link key={title} href={`/dashboard/inventory${href}`} className="rounded-xl border border-zinc-100 p-2 hover:border-zinc-300">
            <p className="text-[11px] text-zinc-500">{title}</p>
            <p className="text-lg font-bold tabular-nums text-zinc-900">{value}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
