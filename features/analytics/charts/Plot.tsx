"use client";

import React, { useId, useState } from "react";
import { bucketLabel, niceMax } from "@/components/charts/ColumnChart";
import { show, type Series, type Unit } from "@/lib/analytics/sheet";
import { cn } from "@/lib/utils";

export type PlotRow = { at: string; label?: string } & Record<string, string | number | null | undefined>;
const INKS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
const HEIGHT = 180;
const TURN = 100;

export const labelOf = (row: PlotRow) => (row.label ?? (/^\d{4}-\d{2}(-\d{2})?$/.test(row.at) ? bucketLabel(row.at) : row.at));
const valueOf = (row: PlotRow, key: string) => (typeof row[key] === "number" ? (row[key] as number) : null);

const short = (value: number) => {
  const size = Math.abs(value);
  const text = size >= 1_000_000 ? `${Math.round(size / 100_000) / 10}m` : size >= 1000 ? `${Math.round(size / 100) / 10}k` : String(Math.round(size * 10) / 10);
  return value < 0 ? `-${text}` : text;
};

/** Values over time as columns or lines, above and below zero. Read it by pointer, with the arrow keys, or as a table. */
export function Plot({ rows, series, unit, currency, label, type = "columns", empty = "Nothing in this period.", band, onPick }: {
  rows: PlotRow[]; series: Series[]; unit: Unit; currency: string; label: string; type?: "columns" | "lines"; empty?: string;
  /** A range drawn behind the lines, such as the likely span of a forecast. */
  band?: { low: string; high: string; label: string };
  onPick?: (row: PlotRow) => void;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const id = useId();
  const keys = [...series.map((s) => s.key), ...(band ? [band.low, band.high] : [])];
  const values = rows.flatMap((r) => keys.map((k) => valueOf(r, k) ?? 0));
  const top = Math.max(0, ...values), bottom = Math.min(0, ...values);
  if (!top && !bottom) return <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center text-xs text-zinc-500">{empty}</p>;

  const high = top ? niceMax(top) : 0, low = bottom ? -niceMax(-bottom) : 0;
  const y = (value: number) => ((high - value) / (high - low)) * HEIGHT;
  const x = (i: number) => ((i + 0.5) / rows.length) * TURN;
  const ticks = low && high ? [high, 0, low].filter((t) => t === 0 || Math.abs(y(t) - y(0)) >= 14) : low ? [0, low / 2, low] : [high, high / 2, 0];
  const every = Math.max(1, Math.ceil(rows.length / 6));
  const shown = active === null ? null : rows[active];
  const say = (row: PlotRow, key: string) => show(valueOf(row, key), unit, currency);
  const move = (step: number) => setActive((now) => Math.min(rows.length - 1, Math.max(0, now === null ? (step > 0 ? 0 : rows.length - 1) : now + step)));
  /** One path per unbroken run of values. */
  const path = (key: string) => rows.map((r, i) => { const v = valueOf(r, key); return v === null ? "" : `${i && valueOf(rows[i - 1], key) !== null ? "L" : "M"}${x(i)} ${y(v)}`; }).join("");
  const spread = band && rows.map((r, i) => ({ i, low: valueOf(r, band.low), high: valueOf(r, band.high) })).filter((p) => p.low !== null && p.high !== null);

  return (
    <div>
      <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600">
        <div className="flex flex-wrap gap-3">
          {(series.length > 1 || band) && series.map((s, i) => <span key={s.key} className="inline-flex items-center gap-1.5"><span aria-hidden className={cn("rounded-sm", type === "lines" ? "h-0.5 w-4" : "h-2.5 w-2.5")} style={{ background: INKS[i] }} />{s.label}</span>)}
          {band && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-sm opacity-25" style={{ background: INKS[series.length - 1] }} />{band.label}</span>}
        </div>
        <button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="min-h-8 cursor-pointer font-semibold text-zinc-600 underline underline-offset-2 print:hidden">{table ? "Show chart" : "Show table"}</button>
      </div>
      {table ? (
        <div className="max-h-64 overflow-auto rounded-xl border border-zinc-200" tabIndex={0} role="region" aria-label={`${label}, table`}>
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-zinc-100 text-zinc-500"><th className="px-3 py-2">Period</th>{series.map((s) => <th key={s.key} className="px-3 py-2 text-right">{s.label}</th>)}{band && <th className="px-3 py-2 text-right">{band.label}</th>}</tr></thead>
            <tbody className="divide-y divide-zinc-100">{rows.map((row) => <tr key={row.at}><td className="px-3 py-1.5 whitespace-nowrap">{labelOf(row)}</td>{series.map((s) => <td key={s.key} className="px-3 py-1.5 text-right tabular-nums">{say(row, s.key)}</td>)}{band && <td className="px-3 py-1.5 text-right tabular-nums">{valueOf(row, band.low) === null ? "—" : `${say(row, band.low)} to ${say(row, band.high)}`}</td>}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-10" onMouseLeave={() => setActive(null)}>
          {ticks.map((tick) => (
            <span key={tick} aria-hidden className="absolute right-0 left-0 flex items-center gap-1.5 text-[10px] text-zinc-500" style={{ top: y(tick) - 7 }}>
              <span className="w-8 text-right tabular-nums">{short(tick)}</span><span className={cn("flex-1 border-t", tick === 0 ? "border-zinc-400" : "border-zinc-200")} />
            </span>
          ))}
          <div tabIndex={0} role="group" aria-label={`${label}. Use the left and right arrow keys to read the values.`} aria-describedby={shown ? id : undefined} style={{ height: HEIGHT }}
            className="relative flex rounded outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); move(e.key === "ArrowRight" ? 1 : -1); }
              if (e.key === "Enter" && shown && onPick) onPick(shown);
              if (e.key === "Escape") setActive(null);
            }}>
            {type === "lines" && (
              <svg aria-hidden viewBox={`0 0 ${TURN} ${HEIGHT}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
                {spread && spread.length > 1 && <path d={`${spread.map((p, n) => `${n ? "L" : "M"}${x(p.i)} ${y(p.high!)}`).join("")}${[...spread].reverse().map((p) => `L${x(p.i)} ${y(p.low!)}`).join("")}Z`} fill={INKS[series.length - 1]} opacity={0.18} />}
                {series.map((s, i) => <path key={s.key} d={path(s.key)} fill="none" stroke={INKS[i]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
              </svg>
            )}
            {rows.map((row, i) => (
              <div key={row.at} aria-hidden onMouseEnter={() => setActive(i)} onClick={() => { setActive(i); onPick?.(row); }}
                className={cn("relative h-full min-w-0 flex-1", active === i && "bg-zinc-500/10", onPick && "cursor-pointer")}>
                {type === "columns" ? (
                  <span className="absolute inset-0 flex justify-center gap-[2px] px-px">
                    {series.map((s, n) => { const v = valueOf(row, s.key) ?? 0, from = y(Math.max(0, v)), size = Math.max(v ? 2 : 0, Math.abs(y(v) - y(0))); return <span key={s.key} className={cn("w-full max-w-5", v < 0 ? "rounded-b" : "rounded-t")} style={{ marginTop: v < 0 ? y(0) : from + (Math.abs(y(v) - y(0)) - size), height: size, background: INKS[n] }} />; })}
                  </span>
                ) : series.map((s, n) => { const v = valueOf(row, s.key), alone = v !== null && valueOf(rows[i - 1] ?? row, s.key) === null; return v !== null && (active === i || alone || rows.length < 3) ? <span key={s.key} className="absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white dark:border-zinc-900" style={{ top: y(v), background: INKS[n] }} /> : null; })}
              </div>
            ))}
          </div>
          <div aria-hidden className="mt-1 flex text-[10px] text-zinc-500">{rows.map((row, i) => <span key={row.at} className="flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap">{i % every === 0 && labelOf(row)}</span>)}</div>
          {shown && (
            <div id={id} role="status" className="pointer-events-none absolute top-0 z-10 max-w-[60%] rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] text-zinc-700 shadow-lg"
              style={active! < rows.length / 2 ? { left: `calc(2.5rem + (100% - 2.5rem) * ${(active! + 1) / rows.length} + 4px)` } : { right: `calc((100% - 2.5rem) * ${1 - active! / rows.length} + 4px)` }}>
              <p className="font-semibold text-zinc-900">{labelOf(shown)}</p>
              {series.map((s, i) => valueOf(shown, s.key) !== null && <p key={s.key} className="flex flex-wrap items-center gap-x-1.5"><span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: INKS[i] }} />{s.label}: <b className="tabular-nums">{say(shown, s.key)}</b></p>)}
              {band && valueOf(shown, band.low) !== null && <p>{band.label}: <b className="tabular-nums">{say(shown, band.low)} to {say(shown, band.high)}</b></p>}
              {onPick && <p className="text-zinc-500">Click to see the records</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A small line without axes. The card beside it says the value. */
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2 || !values.some(Boolean)) return null;
  const top = Math.max(0, ...values), bottom = Math.min(0, ...values);
  const at = (v: number, i: number) => `${(i / (values.length - 1)) * 100} ${2 + ((top - v) / (top - bottom || 1)) * 24}`;
  return (
    <svg aria-hidden viewBox="0 0 100 28" preserveAspectRatio="none" className="h-7 w-full overflow-visible">
      <path d={values.map((v, i) => `${i ? "L" : "M"}${at(v, i)}`).join("")} fill="none" stroke="var(--series-1)" strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Named amounts, largest first, above and below zero. Each line can open its records. */
export function Bars({ rows, unit, currency, empty = "Nothing in this period.", onPick }: { rows: { at: string; label: string; value: number; note?: string }[]; unit: Unit; currency: string; empty?: string; onPick?: (at: string, label: string) => void }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 0);
  if (!max) return <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center text-xs text-zinc-500">{empty}</p>;
  return (
    <ul className="space-y-2.5 text-xs">
      {rows.map((row) => {
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words font-medium text-zinc-700">{row.label}</span><span className={cn("shrink-0 font-bold tabular-nums", row.value < 0 ? "text-rose-700" : "text-zinc-900")}>{show(row.value, unit, currency)}{row.note && <span className="ml-1.5 font-normal text-zinc-500">{row.note}</span>}</span></span>
            <span aria-hidden className="mt-1 block h-2 rounded-r bg-zinc-100"><span className="block h-full rounded-r" style={{ width: `${(Math.abs(row.value) / max) * 100}%`, background: row.value < 0 ? "var(--series-2)" : "var(--series-1)" }} /></span>
          </>
        );
        return <li key={row.at}>{onPick ? <button type="button" onClick={() => onPick(row.at, row.label)} className="block w-full cursor-pointer rounded-lg text-left outline-offset-4 hover:opacity-80">{body}</button> : body}</li>;
      })}
    </ul>
  );
}
