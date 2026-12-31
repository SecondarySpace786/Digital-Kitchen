"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Download, Printer, Settings2, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { downloadCsv } from "@/features/inventory/export";
import { show } from "@/lib/analytics/sheet";
import { cn } from "@/lib/utils";
import type { ForecastView } from "@/services/analytics/forecast.service";
import { Bars, Plot } from "../charts/Plot";
import { RulesSheet } from "../RulesSheet";
import { FIELD, LINK, Panel, Pill, usePage, type View, type Wire } from "../shared";
import { Cards, Notices, TablePanel } from "../SheetView";

const FIGURES = [["sales", "Net sales"], ["orders", "Orders"], ["delivery", "Delivery orders"], ["tables", "Table visits"]] as const;
const AHEAD = [["tomorrow", "Tomorrow"], ["week", "Next 7 days"], ["month", "Next 30 days"]] as const;
const amount = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

function Kitchen({ data, days }: { data: Wire<ForecastView>; days: string }) {
  const { rights } = usePage();
  const [shown, setShown] = useState<string | null>(null);
  const { rows, without } = data.plan;
  const short = rows.filter((r) => r.toOrder > 0);
  const draft = `/dashboard/inventory/purchases?${new URLSearchParams({ add: "1", items: short.slice(0, 30).map((r) => `${r.ingredientId}:${r.toOrder}:${r.unit}`).join(",") })}`;
  return (
    <Panel title={`Kitchen preparation, ${days.toLowerCase()}`} note={`Expected portions times the recipe, with preparation loss. Usable means on hand, less what is reserved and the safety stock; expired stock is not counted.${without ? ` ${without} expected ${without === 1 ? "dish has" : "dishes have"} no recipe and cannot be included.` : ""}`}
      actions={rows.length > 0 && <><Button size="sm" variant="outline" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCsv("Shopping list", ["Ingredient", "Unit", "Needed", "Usable", "Short", "On the way", "To order"], rows.map((r) => [r.name, r.unit, r.required, r.usable, r.shortage, r.incoming, r.toOrder]))}>List</Button><Button size="sm" variant="outline" leftIcon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>Print</Button>{rights.purchase && short.length > 0 && <Link href={draft} className={LINK}><ShoppingCart className="h-3.5 w-3.5" />Prepare a purchase</Link>}</>}>
      {!rows.length ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">No ingredients to prepare. Dishes need two weeks of sales and a recipe.</p> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Ingredients to prepare"><table className="w-full text-left text-xs">
        <thead><tr className="border-b border-zinc-200 text-[11px] text-zinc-500">{["Ingredient", "Needed", "On hand", "Reserved", "Safety", "Usable", "Short", "On the way", "Expires before use"].map((h, i) => <th key={h} className={cn("py-2 pr-4 font-semibold whitespace-nowrap", i && "text-right")}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-zinc-100 text-zinc-700 tabular-nums">{rows.map((r) => <React.Fragment key={r.ingredientId}>
          <tr><td className="py-2 pr-4"><button type="button" aria-expanded={shown === r.ingredientId} onClick={() => setShown(shown === r.ingredientId ? null : r.ingredientId)} className="cursor-pointer text-left font-semibold text-zinc-900 underline decoration-zinc-300 underline-offset-2">{r.name}</button></td>
            {[r.required, r.onHand, r.reserved, r.safety, r.usable].map((n, i) => <td key={i} className="py-2 pr-4 text-right whitespace-nowrap">{amount(n)} {r.unit}</td>)}<td className="py-2 pr-4 text-right whitespace-nowrap">{r.shortage > 0 ? <Pill tone="bad">{amount(r.shortage)} {r.unit}</Pill> : "—"}</td>{[r.incoming, r.expiring].map((n, i) => <td key={i} className="py-2 pr-4 text-right whitespace-nowrap">{n ? `${amount(n)} ${r.unit}` : "—"}</td>)}</tr>
          {shown === r.ingredientId && <tr><td colSpan={9} className="bg-zinc-50 px-3 py-2 text-zinc-600">Used in: {r.dishes.map((d) => `${d.dish} (${amount(d.portions)} portions, ${amount(d.amount)} ${r.unit})`).join(", ")}</td></tr>}
        </React.Fragment>)}</tbody></table></div>}
      <p className="mt-2 text-[11px] text-zinc-500">Nothing is bought or taken from stock here. A purchase starts as a draft that you check and approve.</p>
    </Panel>
  );
}

export function Forecast({ view }: { view: View }) {
  const { go, params, rights } = usePage();
  const [editing, setEditing] = useState(false);
  const data = view.sheet.extra as Wire<ForecastView>;
  const ahead = AHEAD.find(([key]) => key === params.get("horizon")) ?? AHEAD[1];
  const unit = data.metric === "sales" ? "MONEY" : "NUMBER";
  const name = FIGURES.find(([key]) => key === data.metric)![1];
  const past = data.history.map((h) => ({ at: h.day, actual: h.value as number | null, expected: null as number | null, low: null as number | null, high: null as number | null }));
  const rows = [...past, ...data.forecast.days.map((d) => ({ at: d.day, actual: null, expected: d.value, low: d.low, high: d.high }))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <select aria-label="Figure" className={cn(FIELD, "w-auto")} value={data.metric} onChange={(e) => go({ metric: e.target.value })}>{FIGURES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <select aria-label="Days ahead" className={cn(FIELD, "w-auto")} value={ahead[0]} onChange={(e) => go({ horizon: e.target.value })}>{AHEAD.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        {rights.configure && <Button size="sm" variant="outline" leftIcon={<Settings2 className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>Unusual days{data.excluded.length ? ` (${data.excluded.length})` : ""}</Button>}
      </div>
      <Notices items={view.sheet.notices} />
      <Cards cards={view.sheet.cards} currency={view.currency} />
      <Panel title={`${name}: what happened and what to expect`} note={`Actual figures end yesterday.${data.todaySoFar !== null ? ` Today so far: ${show(data.todaySoFar, unit, view.currency)}, not used in the forecast.` : ""}${data.forecast.method ? ` Method: ${data.forecast.method === "LAST_WEEK" ? "the same as last week, because it was closer in the test" : "recent average of the same weekday"}.` : ""}`}>
        <Plot type="lines" label={`${name}, actual and forecast`} unit={unit} currency={view.currency} rows={rows} series={[{ key: "actual", label: "Actual" }, { key: "expected", label: "Forecast" }]} band={data.forecast.enough ? { low: "low", high: "high", label: "Likely range" } : undefined} empty="There is not enough history yet." />
      </Panel>
      {data.metric !== "tables" && <Panel title="Busiest hours to expect" note="Share of all orders in the last eight weeks, by hour."><Bars unit="PERCENT" currency="" rows={data.hours.filter((h) => h.orders).sort((a, b) => b.orders - a.orders).slice(0, 6).map((h) => ({ at: String(h.hour), label: `${String(h.hour).padStart(2, "0")}:00`, value: h.share }))} empty="There are no orders yet." /></Panel>}
      <Kitchen data={data} days={ahead[1]} />
      {view.sheet.tables.filter((t) => t.id !== "plan").map((t) => <TablePanel key={t.id} table={t} currency={view.currency} />)}
      {editing && <RulesSheet part="forecast" onClose={() => setEditing(false)} />}
    </div>
  );
}
