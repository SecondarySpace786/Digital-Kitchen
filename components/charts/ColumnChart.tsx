"use client";

import React, { useId, useState } from "react";
import { cn } from "@/lib/utils";

export interface Series<K extends string> { key: K; label: string }
type Row<K extends string> = { at: string } & Record<K, number>;

const FILLS = ["var(--series-1)", "var(--series-2)"];
const HEIGHT = 150;

/** A round number at or above the largest value, so the grid reads easily. */
export function niceMax(value: number) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((n) => n * step).find((n) => n >= value)!;
}

const short = (value: number) => (value >= 1_000_000 ? `${Math.round(value / 100_000) / 10}m` : value >= 1000 ? `${Math.round(value / 100) / 10}k` : String(value));

/** "2026-03-04" becomes "4 Mar" and "2026-03" becomes "Mar 26". */
export function bucketLabel(at: string) {
  const date = new Date(`${at.length === 7 ? `${at}-01` : at}T00:00:00Z`);
  return date.toLocaleDateString("en-GB", at.length === 7 ? { month: "short", year: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Up to two measures of the same unit over time. Each value can be read by pointer, keyboard or as a table. */
export function ColumnChart<K extends string>({ rows, series, label, empty }: { rows: Row<K>[]; series: Series<K>[]; label: string; empty: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const id = useId();
  const largest = Math.max(0, ...rows.flatMap((row) => series.map((s) => row[s.key])));
  if (!largest) return <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center text-xs text-zinc-500">{empty}</p>;
  const max = niceMax(largest);
  const every = Math.ceil(rows.length / 6);
  const shown = active === null ? null : rows[active];

  return (
    <div>
      <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600">
        <div className="flex flex-wrap gap-3">
          {series.length > 1 && series.map((s, i) => <span key={s.key} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: FILLS[i] }} />{s.label}</span>)}
        </div>
        <button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="min-h-8 cursor-pointer font-semibold text-zinc-600 underline underline-offset-2">{table ? "Show chart" : "Show table"}</button>
      </div>
      {table ? (
        <div className="max-h-56 overflow-auto rounded-xl border border-zinc-200">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{label}</caption>
            <thead><tr className="border-b border-zinc-100 text-zinc-500"><th className="px-3 py-2">Date</th>{series.map((s) => <th key={s.key} className="px-3 py-2 text-right">{s.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-zinc-100">{rows.map((row) => <tr key={row.at}><td className="px-3 py-1.5">{bucketLabel(row.at)}</td>{series.map((s) => <td key={s.key} className="px-3 py-1.5 text-right tabular-nums">{row[s.key].toLocaleString()}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-8" onMouseLeave={() => setActive(null)}>
          {[0, 0.5, 1].map((part) => (
            <span key={part} aria-hidden className="absolute right-0 left-0 flex items-center gap-1.5 text-[10px] text-zinc-500" style={{ top: HEIGHT * (1 - part) - 6 }}>
              <span className="w-6 text-right tabular-nums">{short(max * part)}</span><span className="flex-1 border-t border-zinc-200" />
            </span>
          ))}
          <div role="group" aria-label={label} className="relative flex items-end" style={{ height: HEIGHT }}>
            {rows.map((row, i) => (
              <button key={row.at} type="button" aria-label={`${bucketLabel(row.at)}: ${series.map((s) => `${s.label} ${row[s.key].toLocaleString()}`).join(", ")}`} aria-describedby={active === i ? id : undefined}
                onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)}
                className={cn("flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-t px-px outline-none focus-visible:ring-2 focus-visible:ring-amber-500", active === i && "bg-zinc-500/10")}>
                {series.map((s, n) => <span key={s.key} aria-hidden className="w-full max-w-4 rounded-t transition-[height] duration-300 motion-reduce:transition-none" style={{ height: row[s.key] ? Math.max(2, (row[s.key] / max) * HEIGHT) : 0, background: FILLS[n] }} />)}
              </button>
            ))}
          </div>
          <div aria-hidden className="mt-1 flex text-[10px] text-zinc-500">{rows.map((row, i) => <span key={row.at} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">{i % every === 0 && <span className="inline-block -translate-x-0">{bucketLabel(row.at)}</span>}</span>)}</div>
          {shown && (
            <div id={id} role="tooltip" className="pointer-events-none absolute top-0 z-10 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] text-zinc-700 shadow-lg"
              style={active! < rows.length / 2 ? { left: `calc(2rem + (100% - 2rem) * ${(active! + 1) / rows.length} + 4px)` } : { right: `calc((100% - 2rem) * ${1 - active! / rows.length} + 4px)` }}>
              <p className="font-semibold text-zinc-900">{bucketLabel(shown.at)}</p>
              {series.map((s, i) => <p key={s.key} className="flex items-center gap-1.5 whitespace-nowrap"><span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: FILLS[i] }} />{s.label}: <b className="tabular-nums">{shown[s.key].toLocaleString()}</b></p>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
