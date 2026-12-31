"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUp, ArrowUpRight, ChevronDown, Info, TriangleAlert } from "lucide-react";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { tone } from "@/lib/analytics/growth";
import { show, type Card, type Chart, type Notice, type Row, type Table } from "@/lib/analytics/sheet";
import { cn } from "@/lib/utils";
import { Bars, Plot, Spark } from "./charts/Plot";
import { Panel, usePage, type View } from "./shared";

export const Notices = ({ items }: { items: Notice[] }) => items.length ? (
  <ul className="space-y-2">{items.map((n) => { const Icon = n.tone === "warning" ? TriangleAlert : Info; return <li key={n.text} className={cn("flex items-start gap-2 rounded-xl border px-3 py-2 text-xs", n.tone === "warning" ? "border-amber-200 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" : "border-zinc-200 bg-zinc-50 text-zinc-600")}><Icon aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" /><span>{n.text}</span></li>; })}</ul>
) : null;

function Change({ card, currency }: { card: Card; currency: string }) {
  if (!card.growth) return null;
  const { change, previous } = card.growth;
  const mood = tone(change, card.lowerIsBetter);
  const Icon = !change ? ArrowRight : change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-zinc-500">
      <span className={cn("inline-flex items-center gap-0.5 font-bold", mood === "good" ? "text-emerald-700 dark:text-emerald-400" : mood === "bad" ? "text-rose-700 dark:text-rose-400" : "text-zinc-600")}><Icon aria-hidden className="h-3.5 w-3.5" />{change === null ? (card.value ? "New" : "No change") : `${change > 0 ? "+" : ""}${show(change, "PERCENT")}`}</span>
      <span>before: {show(previous, card.unit, currency)}</span>
    </p>
  );
}

export function KpiCard({ card, currency }: { card: Card; currency: string }) {
  const { open } = usePage();
  const [help, setHelp] = useState(false);
  const value = show(card.value, card.unit, currency);
  const link = "mt-auto inline-flex min-h-8 cursor-pointer items-center gap-1 self-start pt-2 text-[11px] font-semibold text-amber-800 hover:underline dark:text-amber-400 print:hidden";
  return (
    <div className="motion-card flex min-w-0 flex-col rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs hover:border-zinc-300">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-zinc-600">{card.label}</p>
        <button type="button" aria-expanded={help} aria-label={`What does ${card.label} mean?`} onClick={() => setHelp(!help)} className="-m-1.5 shrink-0 cursor-pointer rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 print:hidden"><Info className="h-4 w-4" /></button>
      </div>
      <p className={cn("mt-1 break-words font-bold tracking-tight text-zinc-900 tabular-nums", card.text || value.length > 14 ? "text-lg" : "text-xl")}>{card.text ?? <AnimatedCounter value={value} />}</p>
      {card.text && card.value !== null && <p className="text-xs text-zinc-600 tabular-nums">{value}</p>}
      {card.caution && <p className="mt-1 text-[11px] font-semibold text-amber-800 dark:text-amber-400">{card.caution}</p>}
      <Change card={card} currency={currency} />
      {card.spark && <div className="mt-2"><Spark values={card.spark} /></div>}
      {help && <p className="mt-2 rounded-lg bg-zinc-50 p-2 text-[11px] text-zinc-600">{card.help}</p>}
      {card.drill ? <button type="button" className={link} onClick={() => open(card.drill!, card.label)}>Show the records<ArrowRight aria-hidden className="h-3 w-3" /></button> : card.href ? <Link className={link} href={card.href}>View details<ArrowRight aria-hidden className="h-3 w-3" /></Link> : null}
    </div>
  );
}

export const Cards = ({ cards, currency }: { cards: Card[]; currency: string }) => cards.length ? <div className="grid grid-cols-1 gap-3 min-[430px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{cards.map((c) => <KpiCard key={c.key} card={c} currency={currency} />)}</div> : null;

export function ChartPanel({ chart, currency }: { chart: Chart; currency: string }) {
  const { open } = usePage();
  const pick = chart.drill && ((at: string, label?: string) => open({ list: chart.drill!.list, params: { [chart.drill!.param]: at } }, label));
  return (
    <Panel title={chart.title} note={chart.note}>
      {chart.type === "bars"
        ? <Bars rows={chart.rows.map((r) => ({ at: r.at, label: r.label ?? r.at, value: Number(r[chart.series[0].key] ?? 0) }))} unit={chart.unit} currency={currency} empty={chart.empty} onPick={pick} />
        : <Plot rows={chart.rows} series={chart.series} unit={chart.unit} currency={currency} label={chart.title} type={chart.type} empty={chart.empty} onPick={pick && ((r) => pick(r.at, r.label))} />}
    </Panel>
  );
}

const FEW = 10;

/** A table that sorts by any column and opens the records of a line. The total always covers every line, also the hidden ones. */
export function TableView({ table, currency, onPick }: { table: Table; currency: string; onPick?: (row: Row) => void }) {
  const [sort, setSort] = useState<{ key: string; down: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const rows = sort ? [...table.rows].sort((a, b) => {
    const [x, y] = [a[sort.key], b[sort.key]];
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * (sort.down ? -1 : 1);
  }) : table.rows;
  const number = (unit: string) => unit !== "TEXT" && unit !== "DATE";
  if (!table.rows.length) return <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">{table.empty ?? "Nothing in this period."}</p>;
  return (
    <>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={table.title}>
        <table className="w-full text-left text-xs">
          <thead><tr className="border-b border-zinc-200 text-[11px] text-zinc-500">{table.columns.map((c) => { const own = sort?.key === c.key; const Icon = own && !sort.down ? ArrowUp : ArrowDown; return (
            <th key={c.key} aria-sort={own ? (sort.down ? "descending" : "ascending") : undefined} className={cn("py-1 pr-4 font-semibold last:pr-0", number(c.unit) && "text-right")}><button type="button" className="inline-flex min-h-8 cursor-pointer items-center gap-1 whitespace-nowrap hover:text-zinc-900" onClick={() => setSort(own && sort.down === number(c.unit) ? { key: c.key, down: !sort.down } : own ? null : { key: c.key, down: number(c.unit) })}>{c.label}{own && <Icon aria-hidden className="h-3 w-3" />}</button></th>
          ); })}</tr></thead>
          <tbody className="divide-y divide-zinc-100 text-zinc-700">{(all ? rows : rows.slice(0, FEW)).map((row) => (
            <tr key={row.id} className={onPick && "hover:bg-zinc-50"}>{table.columns.map((c, i) => <td key={c.key} className={cn("py-2 pr-4 align-top last:pr-0", number(c.unit) ? "text-right tabular-nums whitespace-nowrap" : i ? cn("max-w-72 break-words", String(row[c.key] ?? "").length > 40 ? "min-w-48" : "min-w-24") : "min-w-28 max-w-60 break-words font-semibold text-zinc-900", typeof row[c.key] === "number" && (row[c.key] as number) < 0 && "text-rose-700 dark:text-rose-400")}>
              {i === 0 && onPick ? <button type="button" className="cursor-pointer text-left font-semibold text-zinc-900 underline decoration-zinc-300 underline-offset-2 hover:decoration-amber-600" onClick={() => onPick(row)}>{show(row[c.key], c.unit, currency)}</button> : show(row[c.key], c.unit, currency)}
            </td>)}</tr>
          ))}</tbody>
          {table.total && <tfoot><tr className="border-t-2 border-zinc-200 font-bold text-zinc-900">{table.columns.map((c, i) => <td key={c.key} className={cn("py-2 pr-4 last:pr-0", number(c.unit) && "text-right tabular-nums whitespace-nowrap")}>{c.key in table.total! ? show(table.total![c.key], c.unit, currency) : i === 0 ? "Total" : ""}</td>)}</tr></tfoot>}
        </table>
      </div>
      {rows.length > FEW && <button type="button" onClick={() => setAll(!all)} className="mt-2 inline-flex min-h-9 cursor-pointer items-center gap-1 text-xs font-semibold text-zinc-700 print:hidden"><ChevronDown aria-hidden className={cn("h-3.5 w-3.5 transition-transform", all && "rotate-180")} />{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </>
  );
}

export function TablePanel({ table, currency }: { table: Table; currency: string }) {
  const { open } = usePage();
  const { drill } = table;
  return <Panel title={table.title} note={table.note}><TableView table={table} currency={currency} onPick={drill && ((row) => open({ list: drill.list, params: { [drill.param]: row.id } }, String(row.name ?? "")))} /></Panel>;
}

/** Any analytics tab: what to know first, the main figures, the charts and the tables. */
export function SheetView({ view, before, after }: { view: View; before?: React.ReactNode; after?: React.ReactNode }) {
  const { sheet, currency } = view;
  return (
    <div className="space-y-4">
      <Notices items={sheet.notices} />
      <Cards cards={sheet.cards} currency={currency} />
      {before}
      {sheet.charts.length > 0 && <div className={cn("grid gap-4", sheet.charts.length > 1 && "lg:grid-cols-2")}>{sheet.charts.map((c) => <ChartPanel key={c.id} chart={c} currency={currency} />)}</div>}
      {sheet.tables.map((t) => <TablePanel key={t.id} table={t} currency={currency} />)}
      {after}
    </div>
  );
}
