"use client";

import React from "react";
import { Download } from "lucide-react";
import { BarList } from "@/components/charts/BarList";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { CARD, Loading, Problem } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { Chart } from "@/features/loyalty/OverviewTab";
import { LINK } from "@/features/loyalty/shared";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency, wrappable } from "@/lib/utils";
import type { DeliveryAnalytics } from "@/services/delivery/analytics.service";
import { PeriodPicker, useKept, usePeriod } from "./parts";

const minutes = (value: number | null) => (value === null ? "–" : `${value} min`);

function Breakdown({ title, rows, currency }: { title: string; rows: DeliveryAnalytics["zones"]; currency: string }) {
  const money = (v: number) => formatCurrency(v, currency);
  return (
    <section className={cn(CARD, "min-w-0")}><h3 className="text-sm font-bold text-zinc-900">{title}</h3>
      {!rows.length ? <p className="mt-3 text-xs text-zinc-500">Nothing in this period.</p> : <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={title}><table className="w-full text-left text-xs"><thead><tr className="border-b border-zinc-100 text-[11px] text-zinc-500">{["Name", "Delivered", "Failed", "On time", "Average", "Sales", "Fees", "Rider pay", "Margin*", "Complaints", "Rating"].map((h) => <th key={h} className="py-2 pr-4 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-zinc-100 tabular-nums">{rows.map((r) => <tr key={r.name}><td className="py-2 pr-4 font-semibold text-zinc-900">{r.name}</td><td className="py-2 pr-4">{r.delivered}</td><td className="py-2 pr-4">{r.failed}</td><td className="py-2 pr-4">{r.promised ? `${r.onTime}%` : "–"}</td><td className="py-2 pr-4 whitespace-nowrap">{minutes(r.minutes.total)}</td><td className="py-2 pr-4">{money(r.foodSales)}</td><td className="py-2 pr-4">{money(r.fees)}</td><td className="py-2 pr-4">{money(r.riderPay)}</td><td className="py-2 pr-4">{money(r.margin)}</td><td className="py-2 pr-4">{r.complaints}</td><td className="py-2 pr-4">{r.rating ?? "–"}</td></tr>)}</tbody></table></div>}
    </section>
  );
}

export function AnalyticsTab() {
  const { state, setState, query } = usePeriod("this_month");
  const search = query && new URLSearchParams(query);
  const { data, error, loading, refresh } = useFetched<DeliveryAnalytics>(search && `/api/delivery/analytics?${search}`, TOPICS.delivery);
  const a = useKept(data);
  if (!a) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const s = a.summary;
  const money = (v: number) => formatCurrency(v, a.currency);
  const busiest = a.hours.filter((h) => h.total).map((h) => ({ name: `${String(h.hour).padStart(2, "0")}:00`, value: h.total }));
  const tiles: [string, string, string][] = [
    ["Delivered", String(s.delivered), `of ${s.total} orders`], ["Success rate", s.delivered + s.failed ? `${s.success}%` : "–", `${s.failed} failed, ${s.retried} tried again`], ["On time", s.promised ? `${s.onTime}%` : "–", "Within the promised time"], ["Order to door", minutes(s.minutes.total), s.km === null ? "Average" : `Average ${s.km} km`],
    ["Food sales", money(s.foodSales), "Delivered orders, without tax"], ["Delivery charges", money(s.fees), s.waivedFees ? `${money(s.waivedFees)} waived` : "Paid by customers"], ["Rider pay", money(s.riderPay), "Without tips"], ["Delivery margin", money(s.margin), "Estimated: charges less rider pay"],
    ["Complaints", String(s.complaints), "About these deliveries"], ["Customer rating", s.rating === null ? "–" : `${s.rating} of 5`, `${s.ratings} ${s.ratings === 1 ? "review" : "reviews"}`],
  ];
  return (
    <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2"><PeriodPicker state={state} setState={setState} /><span className="mr-auto text-[11px] text-zinc-500">{a.period.from} to {a.period.to}</span>{(["csv", "pdf"] as const).map((f) => <a key={f} href={`/api/delivery/analytics?${search ?? ""}&format=${f}`} download className={cn(LINK, "h-10")}><Download className="h-3.5 w-3.5" />{f.toUpperCase()}</a>)}</div>
      {error && <Problem text={error} retry={refresh} />}
      {a.capped && <p className="text-xs text-amber-800">This period is very large, so only the newest orders are counted. Choose a shorter one.</p>}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-5">{tiles.map(([label, value, note]) => <div key={label} className="min-w-0 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs"><p className="text-[11px] font-semibold text-zinc-500">{label}</p><p className="mt-1 text-lg font-bold break-words text-zinc-900 tabular-nums">{wrappable(value)}</p><p className="text-[10px] text-zinc-500">{note}</p></div>)}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Chart title="Deliveries per day"><ColumnChart label="Deliveries per day" empty="No deliveries in this period." series={[{ key: "delivered", label: "Delivered" }, { key: "failed", label: "Failed" }]} rows={a.days.map((d) => ({ at: d.day, delivered: d.delivered, failed: d.failed }))} /></Chart>
        <Chart title="Where the time goes" note="Average minutes"><BarList empty={s.delivered ? "Every step took less than a minute." : "No finished deliveries."} format={(n) => `${n} min`} rows={([["Kitchen", s.minutes.prepare], ["Finding a rider", s.minutes.assign], ["Rider to pickup", s.minutes.pickup], ["On the road", s.minutes.travel]] as const).flatMap(([name, value]) => (value === null ? [] : [{ name, value }]))} /></Chart>
        <Chart title="Busiest hours" note="Orders by the hour they were placed"><BarList empty="No orders in this period." rows={busiest} /></Chart>
        <Chart title="Why deliveries failed"><BarList empty="None failed." rows={a.failures.map((f) => ({ name: f.reason, value: f.count }))} /></Chart>
      </div>
      <Breakdown title="By zone" rows={a.zones} currency={a.currency} /><Breakdown title="By rider" rows={a.riders} currency={a.currency} />
      <p className="text-[11px] text-zinc-500">* Estimated: delivery charges less rider pay. Fuel, packaging and food cost are not included.</p>
    </div>
  );
}
