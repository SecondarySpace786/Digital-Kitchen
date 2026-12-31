"use client";

import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { col, money, show } from "@/lib/analytics/sheet";
import type { ScenarioInput } from "@/lib/analytics/scenarios";
import { BREAK_EVEN_PROBLEMS, breakEvenPoint } from "@/lib/analytics/simulator";
import { FIELD, Panel, type View } from "../shared";
import { Notices, TableView } from "../SheetView";
import { Amount, ScenarioBar } from "./scenarios";

interface Extra { fixedCosts: number; fixedNote: string; days: number; netSales: number; variableShare: number | null; dishes: { id: string; name: string; price: number; cost: number | null; sold: number }[] }
type Input = ScenarioInput<"BREAK_EVEN">;

/** The best sellers with a known cost, weighted by what was sold. */
function fromBooks(e: Extra): Input {
  const known = e.dishes.filter((d) => d.cost !== null && d.price > 0);
  const top = known.filter((d) => d.sold > 0).slice(0, 5);
  const lines = (top.length ? top : known.slice(0, 1)).map((d) => ({ name: d.name, price: d.price, variableCost: d.cost!, mix: d.sold || 1 }));
  return { fixedCosts: e.fixedCosts, targetProfit: 0, days: e.days, lines: lines.length ? lines : [{ name: "Average order", price: 0, variableCost: 0, mix: 1 }] };
}

export function BreakEven({ view }: { view: View }) {
  const extra = view.sheet.extra as Extra;
  const [input, setInput] = useState<Input>(() => fromBooks(extra));
  const [name, setName] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const r = breakEvenPoint(input);
  const line = (i: number, change: Partial<Input["lines"][number]>) => setInput({ ...input, lines: input.lines.map((l, n) => (n === i ? { ...l, ...change } : l)) });
  const say = (v: number) => show(v, "MONEY", view.currency);
  const points = r.problem ? [] : [{ label: "To break even", p: r.breakEven }, ...(r.target ? [{ label: `To earn ${say(input.targetProfit)}`, p: r.target }] : [])];
  return (
    <div className="space-y-4">
      <Notices items={view.sheet.notices} />
      <Panel title="Break-even calculator" note={`The starting numbers come from ${view.period.from} to ${view.period.to}. ${extra.fixedNote} Change anything; your records stay as they are.`}>
        <ScenarioBar kind="BREAK_EVEN" input={input} name={name} setName={setName} current={current} setCurrent={setCurrent} onOpen={setInput} onReset={() => setInput(fromBooks(extra))}
          compare={(list) => <TableView currency={view.currency} table={{ id: "compare", title: "Scenarios", columns: [col("name", "Scenario"), money("fixed", "Fixed costs"), money("contribution", "Earned per unit"), col("units", "Units to break even", "NUMBER"), money("sales", "Sales to break even")], rows: list.map((s) => { const x = breakEvenPoint(s.input); return { id: s.id, name: s.name, fixed: s.input.fixedCosts, contribution: x.contribution, units: x.problem ? null : x.breakEven.units, sales: x.problem ? null : x.breakEven.sales }; }) }} />} />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Amount label="Fixed costs" min={0} hint="They stay the same however much you sell" value={input.fixedCosts} onChange={(fixedCosts) => setInput({ ...input, fixedCosts })} />
          <Amount label="Profit you want" min={0} value={input.targetProfit} onChange={(targetProfit) => setInput({ ...input, targetProfit })} />
          <Amount label="Open days" min={1} value={input.days} onChange={(days) => setInput({ ...input, days: Math.min(366, Math.max(0, Math.round(days))) })} />
        </div>
        <h3 className="mt-5 text-xs font-bold text-zinc-900">Products</h3>
        <p className="text-[11px] text-zinc-500">With several products, their share of the units sold decides the average. 2 and 1 means two of the first for every one of the second.</p>
        <ul className="mt-2 space-y-3">{input.lines.map((l, i) => <li key={i} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-zinc-200 p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <label className="col-span-2 text-xs font-semibold text-zinc-700 sm:col-span-1">Product<input className={`${FIELD} mt-1`} maxLength={120} list="break-even-dishes" value={l.name} onChange={(e) => { const dish = extra.dishes.find((d) => d.name === e.target.value); line(i, { name: e.target.value, ...(dish ? { price: dish.price, ...(dish.cost !== null ? { variableCost: dish.cost } : {}) } : {}) }); }} /></label>
          <Amount label="Price" min={0} value={l.price} onChange={(price) => line(i, { price })} /><Amount label="Variable cost" min={0} value={l.variableCost} onChange={(variableCost) => line(i, { variableCost })} /><Amount label="Units" min={0} value={l.mix} onChange={(mix) => line(i, { mix })} />
          <Button variant="ghost" size="md" aria-label={`Remove ${l.name || "product"}`} disabled={input.lines.length === 1} onClick={() => setInput({ ...input, lines: input.lines.filter((_, n) => n !== i) })}><X className="h-4 w-4" /></Button>
        </li>)}</ul>
        <datalist id="break-even-dishes">{extra.dishes.map((d) => <option key={d.id} value={d.name} />)}</datalist>
        <Button className="mt-3" size="sm" variant="outline" disabled={input.lines.length >= 12} leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setInput({ ...input, lines: [...input.lines, { name: "", price: 0, variableCost: 0, mix: 1 }] })}>Add a product</Button>
      </Panel>
      <Panel title="Result">
        <p className="mb-3 text-sm text-zinc-700">Each unit leaves <b className="tabular-nums text-zinc-900">{say(r.contribution)}</b> for the fixed costs{r.margin !== null ? `, ${show(r.margin, "PERCENT")} of the price` : ""}.</p>
        {r.problem ? <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{BREAK_EVEN_PROBLEMS[r.problem]}</p> : <div className="grid gap-3 sm:grid-cols-2" role="status">{points.map(({ label, p }) => <div key={label} className="rounded-xl bg-zinc-50 p-4"><p className="text-xs font-semibold text-zinc-600">{label}</p><p className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">{p.units.toLocaleString("en-US")} units</p><p className="text-sm text-zinc-700 tabular-nums">{say(p.sales)} in sales</p><p className="mt-1 text-xs text-zinc-600">{p.unitsPerDay.toLocaleString("en-US")} units or {say(p.salesPerDay)} a day</p>{p.lines.length > 1 && <ul className="mt-2 text-xs text-zinc-600">{p.lines.map((l, i) => <li key={i}>{l.name || "Product"}: {l.units.toLocaleString("en-US")}</li>)}</ul>}</div>)}</div>}
      </Panel>
    </div>
  );
}
