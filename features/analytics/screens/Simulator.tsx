"use client";

import React, { useMemo, useState } from "react";
import { col, money, show, type Unit } from "@/lib/analytics/sheet";
import type { ScenarioInput } from "@/lib/analytics/scenarios";
import { costImpact, PRICE_DEFAULTS, simulatePrice } from "@/lib/analytics/simulator";
import { growth } from "@/lib/analytics/growth";
import { cn } from "@/lib/utils";
import { UrlTabs } from "@/components/ui/UrlTabs";
import { Field, FIELD, Panel, usePage, type View } from "../shared";
import { Notices, TableView } from "../SheetView";
import { Amount, ScenarioBar } from "./scenarios";

interface Extra {
  dishes: { id: string; name: string; price: number; ingredients: number | null; packaging: number; sold: number }[];
  ingredients: { id: string; name: string; unit: string; factor: number; cost: number }[];
  uses: { ingredientId: string; menuItemId: string; dish: string; quantity: number; wastagePercent: number; sold: number; price: number }[];
}
type Price = ScenarioInput<"PRICE">;
type Cost = ScenarioInput<"COST">;

const fromDish = (d?: Extra["dishes"][number]): Price => ({ ...PRICE_DEFAULTS, dish: d?.name ?? "", price: d?.price ?? 0, newPrice: d?.price ?? 0, ingredientCost: d?.ingredients ?? 0, packaging: d?.packaging ?? 0, newPackaging: d?.packaging ?? 0, quantity: d?.sold || 100 });

function PriceSimulator({ extra, currency }: { extra: Extra; currency: string }) {
  const [dish, setDish] = useState(extra.dishes[0]?.id ?? "");
  const first = extra.dishes.find((d) => d.id === dish);
  const [input, setInput] = useState<Price>(() => fromDish(first));
  const [name, setName] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const set = (change: Partial<Price>) => setInput((i) => ({ ...i, ...change }));
  const r = simulatePrice(input);
  const say = (v: number | null, unit: Unit = "MONEY") => show(v, unit, currency);
  const lines: [string, number | null, number | null, Unit, boolean?][] = [["Price received", r.now.price, r.planned.price, "MONEY"], ["Cost of a portion", r.now.cost, r.planned.cost, "MONEY", true], ["Earned per portion", r.now.contribution, r.planned.contribution, "MONEY"], ["Margin", r.now.margin, r.planned.margin, "PERCENT"], ["Portions sold", r.now.quantity, r.planned.quantity, "NUMBER"], ["Sales", r.now.sales, r.planned.sales, "MONEY"], ["Earned in total", r.now.total, r.planned.total, "MONEY"]];
  return (
    <div className="space-y-4">
      <Panel title="What if this dish changes?" note="Start from a dish of the menu or type your own numbers. Costs are food, packaging and other variable costs; rent and wages are not part of this.">
        <ScenarioBar kind="PRICE" input={input} name={name} setName={setName} current={current} setCurrent={setCurrent} onOpen={setInput} onReset={() => setInput(fromDish(first))}
          compare={(list) => <TableView currency={currency} table={{ id: "compare", title: "Scenarios", columns: [col("name", "Scenario"), col("dish", "Dish"), money("price", "Price received"), money("cost", "Cost"), col("margin", "Margin", "PERCENT"), col("quantity", "Portions", "NUMBER"), money("total", "Earned in total"), money("difference", "Against now")], rows: list.map((s) => { const x = simulatePrice(s.input); return { id: s.id, name: s.name, dish: s.input.dish, price: x.planned.price, cost: x.planned.cost, margin: x.planned.margin, quantity: x.planned.quantity, total: x.planned.total, difference: x.difference }; }) }} />} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Dish" className="sm:col-span-2" hint={first && first.ingredients === null ? "This dish has no complete recipe. Type its cost yourself." : undefined}>{(p) => <select {...p} className={FIELD} value={dish} onChange={(e) => { setDish(e.target.value); setInput(fromDish(extra.dishes.find((d) => d.id === e.target.value))); setCurrent(null); }}><option value="">Own numbers</option>{extra.dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}</Field>
          <Amount label="Price now" min={0} value={input.price} onChange={(price) => set({ price })} /><Amount label="New price" min={0} value={input.newPrice} onChange={(newPrice) => set({ newPrice })} />
          <Amount label="Ingredient cost now" min={0} value={input.ingredientCost} onChange={(ingredientCost) => set({ ingredientCost })} /><Amount label="Change of ingredient prices" unit="%" value={input.ingredientChange} onChange={(ingredientChange) => set({ ingredientChange })} />
          <Amount label="Change of the amount used" unit="%" hint="A smaller portion is a negative number" value={input.recipeChange} onChange={(recipeChange) => set({ recipeChange })} /><Amount label="Extra variable cost" min={0} hint="For example a delivery box or a card fee" value={input.otherCost} onChange={(otherCost) => set({ otherCost })} />
          <Amount label="Packaging now" min={0} value={input.packaging} onChange={(packaging) => set({ packaging })} /><Amount label="New packaging" min={0} value={input.newPackaging} onChange={(newPackaging) => set({ newPackaging })} />
          <Amount label="Discount on the new price" unit="%" min={0} value={input.discount} onChange={(discount) => set({ discount: Math.min(100, Math.max(0, discount)) })} /><Amount label="Portions sold now" min={0} value={input.quantity} onChange={(quantity) => set({ quantity })} />
          <Amount label="Expected change of demand" unit="%" hint="Your own guess. The app does not predict how guests react." value={input.demandChange} onChange={(demandChange) => set({ demandChange: Math.max(-100, demandChange) })} />
        </div>
      </Panel>
      <Panel title="Now and planned">
        <p role="status" className="mb-3 text-sm text-zinc-700">You would earn <b className={cn("tabular-nums", r.difference < 0 ? "text-rose-700 dark:text-rose-400" : r.difference > 0 ? "text-emerald-700 dark:text-emerald-400" : "")}>{r.difference > 0 ? "+" : ""}{say(r.difference)}</b> {r.difference < 0 ? "less" : "more"} than now.{" "}{r.quantityToMatch === null ? "At this price each portion loses money, so no number of sales makes up for it." : r.quantityToMatch > 0 && <>To earn the same as now, {r.quantityToMatch.toLocaleString("en-US")} portions are needed.</>}</p>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Now and planned"><table className="w-full text-left text-xs"><thead><tr className="border-b border-zinc-200 text-[11px] text-zinc-500">{["Figure", "Now", "Planned", "Difference"].map((h, i) => <th key={h} className={cn("py-2 pr-4 font-semibold", i && "text-right")}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-zinc-100 tabular-nums">{lines.map(([label, a, b, unit, lower]) => { const d = a !== null && b !== null ? growth(b, a).difference : null; return <tr key={label}><td className="py-2 pr-4 font-semibold text-zinc-900">{label}</td><td className="py-2 pr-4 text-right">{say(a, unit)}</td><td className="py-2 pr-4 text-right font-bold text-zinc-900">{say(b, unit)}</td><td className={cn("py-2 pr-4 text-right", d && (d > 0 === !lower ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"))}>{d === null ? "—" : `${d > 0 ? "+" : ""}${say(d, unit)}`}</td></tr>; })}</tbody></table></div>
      </Panel>
    </div>
  );
}

function CostSimulator({ extra, currency }: { extra: Extra; currency: string }) {
  const start = extra.ingredients.find((i) => extra.uses.some((u) => u.ingredientId === i.id)) ?? extra.ingredients[0];
  const make = (id: string): Cost => {
    const own = extra.ingredients.find((i) => i.id === id);
    const { factor = 1, unit = "kg", cost = 0 } = own ?? {};
    const price = Math.round(cost * factor * 100) / 100;
    return { ingredientId: id, ingredient: own?.name ?? "Ingredient", unit, before: price, after: price,
      lines: extra.uses.filter((u) => u.ingredientId === id).map((u) => ({ dish: u.dish, amount: Math.round(((u.quantity * (1 + u.wastagePercent / 100)) / factor) * 1e6) / 1e6, portions: u.sold })) };
  };
  const [input, setInput] = useState<Cost>(() => make(start?.id ?? ""));
  const [name, setName] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const rows = input.lines.map((l, i) => { const c = costImpact({ amount: l.amount, before: input.before, after: input.after, portions: l.portions }); const price = extra.uses.find((u) => u.ingredientId === input.ingredientId && u.dish === l.dish)?.price ?? null; return { id: String(i), name: l.dish, amount: l.amount, before: c.before, after: c.after, extra: c.extra, share: price ? Math.round((c.extra / price) * 10_000) / 100 : null, portions: l.portions, period: c.period }; });
  const total = Math.round(rows.reduce((s, r) => s + r.period, 0) * 100) / 100;
  const line = (i: number, change: Partial<Cost["lines"][number]>) => setInput({ ...input, lines: input.lines.map((l, n) => (n === i ? { ...l, ...change } : l)) });
  return (
    <div className="space-y-4">
      <Panel title="What if an ingredient gets dearer?" note="The amounts come from your recipes, with preparation loss. Every dish that uses the ingredient is listed.">
        <ScenarioBar kind="COST" input={input} name={name} setName={setName} current={current} setCurrent={setCurrent} onOpen={setInput} onReset={() => setInput(make(input.ingredientId))}
          compare={(list) => <TableView currency={currency} table={{ id: "compare", title: "Scenarios", columns: [col("name", "Scenario"), col("ingredient", "Ingredient"), money("before", "Price now"), money("after", "Price then"), money("total", "Change in total")], rows: list.map((s) => ({ id: s.id, name: s.name, ingredient: `${s.input.ingredient} (${s.input.unit})`, before: s.input.before, after: s.input.after, total: Math.round(s.input.lines.reduce((sum, l) => sum + costImpact({ amount: l.amount, before: s.input.before, after: s.input.after, portions: l.portions }).period, 0) * 100) / 100 })) }} />} />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="Ingredient">{(p) => <select {...p} className={FIELD} value={input.ingredientId} onChange={(e) => { setInput(make(e.target.value)); setCurrent(null); }}>{!extra.ingredients.length && <option value="">No ingredients yet</option>}{extra.ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>}</Field>
          <Amount label={`Price now per ${input.unit}`} min={0} value={input.before} onChange={(before) => setInput({ ...input, before })} /><Amount label={`New price per ${input.unit}`} min={0} value={input.after} onChange={(after) => setInput({ ...input, after })} />
        </div>
      </Panel>
      <Panel title="Dishes that use it" note="Portions are those sold in the chosen period. Change them to plan for more or fewer.">
        <p role="status" className="mb-3 text-sm text-zinc-700">For these portions the ingredient would cost <b className="tabular-nums text-zinc-900">{total > 0 ? "+" : ""}{show(total, "MONEY", currency)}</b> {total < 0 ? "less" : "more"}.</p>
        {!rows.length ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">No recipe uses this ingredient.</p> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Dishes that use the ingredient"><table className="w-full text-left text-xs"><thead><tr className="border-b border-zinc-200 text-[11px] text-zinc-500">{["Dish", `Amount (${input.unit})`, "Cost now", "Cost then", "Per portion", "Of the price", "Portions", "In total"].map((h, i) => <th key={h} className={cn("py-2 pr-4 font-semibold whitespace-nowrap", i && "text-right")}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-zinc-100 tabular-nums">{rows.map((r, i) => <tr key={r.id}><td className="min-w-28 py-2 pr-4 font-semibold text-zinc-900">{r.name}</td><td className="py-2 pr-4 text-right">{r.amount}</td>{[r.before, r.after, r.extra].map((v, n) => <td key={n} className="py-2 pr-4 text-right whitespace-nowrap">{show(v, "MONEY", currency)}</td>)}<td className="py-2 pr-4 text-right">{show(r.share, "PERCENT")}</td><td className="py-2 pr-4 text-right"><input type="number" min={0} aria-label={`Portions of ${r.name}`} className={cn(FIELD, "w-24 text-right")} value={r.portions} onChange={(e) => line(i, { portions: Math.max(0, e.target.valueAsNumber || 0) })} /></td><td className="py-2 pr-4 text-right font-bold whitespace-nowrap text-zinc-900">{show(r.period, "MONEY", currency)}</td></tr>)}</tbody></table></div>}
      </Panel>
    </div>
  );
}

const MODES = [["price", "Price and recipe"], ["ingredient", "Ingredient price"]] as const;

export function Simulator({ view }: { view: View }) {
  const { params, go } = usePage();
  const extra = useMemo(() => view.sheet.extra as Extra, [view]);
  const mode = params.get("mode") === "ingredient" ? "ingredient" : "price";
  return (
    <div className="space-y-4">
      <Notices items={view.sheet.notices} />
      <div className="max-w-sm"><UrlTabs label="Kind of change" tabs={MODES} current={mode} onOpen={(m) => go({ mode: m === "price" ? null : m })} /></div>
      {mode === "price" ? <PriceSimulator extra={extra} currency={view.currency} /> : <CostSimulator extra={extra} currency={view.currency} />}
    </div>
  );
}
