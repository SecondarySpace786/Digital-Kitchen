"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useResource } from "@/features/inventory/useResource";
import { TOPICS } from "@/lib/realtime/topics";
import { PERIODS, type PeriodKey } from "@/lib/finance/period";
import { cn, formatCurrency } from "@/lib/utils";

const SOURCE = { base: "/api/finance", topics: TOPICS.finance };

export const useFinance = <T,>(name: string, query = "") => useResource<T>(name, query, SOURCE);

export function usePeriod(initial: PeriodKey = "this_month") {
  const [period, setPeriod] = useState<PeriodKey>(initial);
  const [dates, setDates] = useState({ from: "", to: "" });
  const query = new URLSearchParams({ period, ...(period === "custom" ? dates : {}) }).toString();
  const box = "h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700";
  const picker = (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Reporting period" className={box} value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)}>
        {PERIODS.map((p) => <option key={p} value={p}>{p.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase())}</option>)}
      </select>
      {period === "custom" && (["from", "to"] as const).map((edge) => (
        <input key={edge} type="date" aria-label={`${edge} date`} className={box} value={dates[edge]} onChange={(e) => setDates({ ...dates, [edge]: e.target.value })} />
      ))}
    </div>
  );
  return { query, picker };
}

export function Tabs({ items, active }: { items: [href: string, label: string][]; active: string }) {
  return (
    <nav aria-label="Finance sections" className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1 print:hidden">
      {items.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === active ? "page" : undefined}
          className={cn("whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors",
            href === active ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100")}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function Panel({ title, children, note }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
      <h2 className="text-sm font-bold text-zinc-900">{title}</h2>
      {note && <p className="text-[11px] text-zinc-500">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Lines({ rows, currency }: { rows: [label: string, value: number | null, strong?: boolean][]; currency: string }) {
  return (
    <dl className="divide-y divide-zinc-100 text-sm">
      {rows.map(([label, value, strong], i) => (
        <div key={`${label}${i}`} className={cn("flex justify-between gap-3 py-1.5", strong ? "font-bold text-zinc-900" : "text-zinc-600")}>
          <dt>{label}</dt>
          <dd className={cn("tabular-nums", (value ?? 0) < 0 && "text-rose-700")}>{value === null ? "—" : formatCurrency(value || 0, currency)}</dd>
        </div>
      ))}
    </dl>
  );
}

export const today = () => new Date().toISOString().slice(0, 10);
