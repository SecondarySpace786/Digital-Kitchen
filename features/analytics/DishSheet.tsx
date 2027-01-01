"use client";

import { sizedImage } from "@/lib/image-url";
import React from "react";
import Link from "next/link";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { growth, tone } from "@/lib/analytics/growth";
import { col, count, money, show, type Unit } from "@/lib/analytics/sheet";
import { cn } from "@/lib/utils";
import { Plot } from "./charts/Plot";
import { Loading, Problem, useAnalytics } from "./shared";
import { TableView } from "./SheetView";

interface Side { quantity: number; net: number; discount: number; refund: number; average: number | null; contribution?: number | null; margin?: number | null; costPerUnit?: number | null; perUnit?: number | null; ingredients?: number | null; packaging?: number }
interface Dish {
  id: string; name: string; kind: string; category: string; imageUrl: string | null; menuPrice: number | null; available: boolean; currency: string; since: string | null; period: { from: string; to: string }; now: Side; before: Side | null; complaints: number | null; costs: boolean;
  recipes: { id: string; name: string; cost: number; packaging: number; wastagePercent: number; lines: { name: string; quantity: number; unit: string; unitCost: number; cost: number }[] }[];
  combo: { price: number; separate: number; saving: number; cost: number | null; contribution: number | null; separateContribution: number | null; parts: { name: string; quantity: number; price: number; cost: number | null }[] } | null;
  history: { month: string; quantity: number; net: number; contribution?: number | null; costPerUnit?: number | null }[];
}

const FIGURES: [keyof Side, string, Unit, boolean?][] = [["quantity", "Portions", "NUMBER"], ["net", "Net sales", "MONEY"], ["average", "Received per portion", "MONEY"], ["costPerUnit", "Cost per portion", "MONEY", true], ["perUnit", "Earned per portion", "MONEY"], ["contribution", "Earned in total", "MONEY"], ["margin", "Margin", "PERCENT"], ["discount", "Discounts", "MONEY", true], ["refund", "Refunds", "MONEY", true]];

export function DishSheet({ id, period, onClose }: { id: string; period: Record<string, string>; onClose: () => void }) {
  const { data: d, error, refresh } = useAnalytics<Dish>("dish", { ...period, id });
  const say = (value: number | null | undefined, unit: Unit = "MONEY") => show(value, unit, d?.currency);
  return (
    <BottomSheet wide eyebrow={d ? d.category : "Dish"} title={d?.name ?? "Dish performance"} onClose={onClose}>
      {!d ? (error ? <Problem text={error} retry={refresh} /> : <Loading />) : (
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- dish photos come from any address the restaurant entered */}
            {d.imageUrl && <img src={sizedImage(d.imageUrl, 240)} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />}
            <p className="text-xs text-zinc-600">{d.menuPrice !== null && <>Menu price {say(d.menuPrice)}. </>}{d.available ? "On sale." : "Not on sale."} {d.since && <>On the menu since {d.since}. </>}Figures from {d.period.from} to {d.period.to}{d.complaints !== null && `, with ${d.complaints} ${d.complaints === 1 ? "complaint" : "complaints"} about this dish`}.</p>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FIGURES.filter(([key]) => key in d.now).map(([key, label, unit, lower]) => {
              const value = d.now[key] ?? null, old = d.before?.[key] ?? null;
              const change = value !== null && old !== null ? growth(value, old).change : null;
              const mood = tone(change, lower);
              return <div key={key} className="min-w-0 rounded-xl bg-zinc-50 p-3"><dt className="text-[11px] text-zinc-600">{label}</dt><dd className="break-words text-sm font-bold text-zinc-900 tabular-nums">{value === null ? "Not known" : say(value, unit)}</dd>{change !== null && change !== 0 && <dd className={cn("text-[11px] font-semibold", mood === "good" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400")}>{change > 0 ? "+" : ""}{change}%</dd>}</div>;
            })}
          </dl>
          <section><h3 className="mb-2 text-xs font-bold text-zinc-900">Net sales by month</h3><Plot label="Net sales by month" currency={d.currency} unit="MONEY" rows={d.history.map((h) => ({ at: h.month, net: h.net }))} series={[{ key: "net", label: "Net sales" }]} /></section>
          {d.costs && <section><h3 className="mb-2 text-xs font-bold text-zinc-900">Price received and cost of a portion by month</h3><Plot type="lines" label="Price and cost by month" currency={d.currency} unit="MONEY" rows={d.history.map((h) => ({ at: h.month, price: h.quantity ? Math.round((h.net / h.quantity) * 100) / 100 : null, cost: h.costPerUnit }))} series={[{ key: "price", label: "Received" }, { key: "cost", label: "Cost" }]} /></section>}
          {d.combo && <section className="space-y-2"><h3 className="text-xs font-bold text-zinc-900">What is in this combo</h3>
            <TableView currency={d.currency} table={{ id: "parts", title: "Dishes in the combo", columns: [col("name", "Dish"), count("quantity", "Portions"), money("price", "Alone"), money("cost", "Cost")], rows: d.combo.parts.map((p, i) => ({ id: String(i), ...p })), total: { price: d.combo.separate, cost: d.combo.cost } }} />
            <p className="text-xs text-zinc-600">Guests save {say(d.combo.saving)}. {d.combo.contribution === null ? "The cost of a dish is not known, so the earnings cannot be worked out." : `A combo earns ${say(d.combo.contribution)}; the same dishes sold alone would earn ${say(d.combo.separateContribution)}.`}</p></section>}
          {d.recipes.map((r) => <section key={r.id}><h3 className="text-xs font-bold text-zinc-900">Recipe{d.recipes.length > 1 ? `: ${r.name}` : ""}</h3><p className="mb-1 text-[11px] text-zinc-500">At today&apos;s ingredient prices{r.wastagePercent ? `, with ${r.wastagePercent}% preparation loss` : ""}{r.packaging ? `, plus ${say(r.packaging)} packaging` : ""}.</p>
            <TableView currency={d.currency} table={{ id: r.id, title: `Recipe ${r.name}`, columns: [col("name", "Ingredient"), count("quantity", "Amount"), col("unit", "Unit"), money("cost", "Cost")], rows: r.lines.map((l, i) => ({ id: String(i), name: l.name, quantity: l.quantity, unit: l.unit, cost: l.cost })), total: { cost: r.cost } }} /></section>)}
          {d.costs && !d.combo && !d.recipes.length && <p className="text-xs text-zinc-600">This dish has no recipe, so its cost is only known where stock was recorded. <Link href="/dashboard/inventory/recipes" className="font-semibold underline">Open recipes</Link></p>}
        </div>
      )}
    </BottomSheet>
  );
}
