"use client";

import React, { useSyncExternalStore } from "react";
import { CheckCircle2, Utensils } from "lucide-react";
import { DISPLAY_KEY } from "@/features/pos/storage";
import type { PosTotals } from "@/lib/pos/totals";
import { formatCurrency } from "@/lib/utils";

interface DisplayState {
  restaurant: string;
  currency: string;
  taxLabel: string;
  items: { name: string; quantity: number; total: number }[];
  totals: PosTotals;
  paid: { total: number; change: number } | null;
}

/** Storage events arrive the moment the till on this computer changes its cart. */
function subscribe(change: () => void) {
  window.addEventListener("storage", change);
  return () => window.removeEventListener("storage", change);
}

export default function CustomerDisplayPage() {
  const raw = useSyncExternalStore(subscribe, () => window.localStorage.getItem(DISPLAY_KEY), () => null);
  const state = raw ? (JSON.parse(raw) as DisplayState) : null;
  const money = (value: number) => formatCurrency(value, state?.currency ?? "PKR");

  if (!state?.items.length) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f8f7f4] p-8 text-center">
        {state?.paid ? <CheckCircle2 className="h-16 w-16 text-emerald-600" /> : <Utensils className="h-16 w-16 text-amber-600" />}
        <h1 className="text-3xl font-bold text-zinc-900">{state?.paid ? "Thank you!" : "Welcome"}</h1>
        {state?.paid ? (
          <p className="text-lg text-zinc-600">
            Paid {money(state.paid.total)}{state.paid.change > 0 && ` · Change ${money(state.paid.change)}`}
          </p>
        ) : (
          <p className="text-zinc-500">{state?.restaurant ?? "Your order will appear here."}</p>
        )}
      </main>
    );
  }

  const { totals } = state;
  const charges: [string, number][] = [
    ["Subtotal", totals.subtotal],
    ["Discount", -totals.discount],
    [state.taxLabel, totals.tax],
    ["Service charge", totals.serviceCharge],
    ["Delivery", totals.deliveryFee],
  ];

  return (
    <main className="flex min-h-screen flex-col gap-4 bg-[#f8f7f4] p-6 sm:p-10">
      <h1 className="text-2xl font-bold text-zinc-900">{state.restaurant}</h1>
      <ul className="flex-1 divide-y divide-zinc-200 rounded-3xl border border-zinc-200 bg-white px-6">
        {state.items.map((item, index) => (
          <li key={index} className="flex justify-between gap-4 py-4 text-base">
            <span className="min-w-0 break-words font-semibold text-zinc-900">{item.quantity} × {item.name}</span>
            <span className="shrink-0 font-bold text-zinc-900">{money(item.total)}</span>
          </li>
        ))}
      </ul>
      <dl className="rounded-3xl border border-zinc-200 bg-white p-6 text-zinc-600">
        {charges.map(([label, value]) =>
          value ? (
            <div key={label} className="flex justify-between">
              <dt>{label}</dt>
              <dd>{money(value)}</dd>
            </div>
          ) : null,
        )}
        <div className="mt-2 flex justify-between border-t border-zinc-200 pt-2 text-3xl font-extrabold text-zinc-900">
          <dt>Total</dt>
          <dd className="text-amber-600">{money(totals.total)}</dd>
        </div>
      </dl>
    </main>
  );
}
