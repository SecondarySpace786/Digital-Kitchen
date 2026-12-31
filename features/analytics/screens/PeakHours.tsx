"use client";

import React, { useState } from "react";
import { WEEKDAYS } from "@/lib/analytics/sums";
import { show, type Unit } from "@/lib/analytics/sheet";
import { cn } from "@/lib/utils";
import { FIELD, Panel, usePage, type View } from "../shared";
import { SheetView } from "../SheetView";

interface Heat { metric: string; unit: Unit; label: string; hours: number[]; closed: number[]; averages: number[][]; totals: number[][]; counts: number[]; metrics: { key: string; label: string }[] }
const DAY_NAMES: readonly string[] = WEEKDAYS;
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

export function PeakHours({ view }: { view: View }) {
  const { go, open } = usePage();
  const heat = view.sheet.extra as Heat;
  const [cell, setCell] = useState<{ day: number; hour: number } | null>(null);
  const max = Math.max(0, ...heat.averages.flat());
  const canOpen = heat.metric === "sales" || heat.metric === "orders" || heat.metric === "delivery";
  const look = cell && { value: heat.averages[cell.day][cell.hour], total: heat.totals[cell.day][cell.hour], count: heat.counts[cell.day] };
  const pick = (day: number, hour: number) => { setCell({ day, hour }); if (canOpen && heat.totals[day][hour]) open({ list: "orders", params: { hour: String(hour), weekday: String(day), ...(heat.metric === "delivery" ? { channel: "DELIVERY" } : {}) } }, `${DAY_NAMES[day]}, ${clock(hour)}`); };
  return (
    <SheetView view={view} before={
      <Panel title={`${heat.label} by weekday and hour`} note="Average of each weekday in the period. A darker square means more."
        actions={<select aria-label="Figure" value={heat.metric} onChange={(e) => go({ metric: e.target.value })} className={cn(FIELD, "w-auto")}>{heat.metrics.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>}>
        {!max ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center text-xs text-zinc-500">Nothing in this period.</p> : <>
          <p role="status" className="mb-2 min-h-9 text-xs text-zinc-600">{look && cell ? <><b className="text-zinc-900">{DAY_NAMES[cell.day]}, {clock(cell.hour)}</b>: {show(look.value, heat.unit, view.currency)} on average, {show(look.total, heat.unit, view.currency)} over {look.count} {DAY_NAMES[cell.day]}{look.count === 1 ? "" : "s"}</> : "Point at a square, or move through them with the Tab key, to read it."}</p>
          <div className="overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="Heatmap">
            <div className="grid min-w-max gap-[2px]" style={{ gridTemplateColumns: `2.75rem repeat(${heat.hours.length}, minmax(1.6rem, 1fr))` }}>
              <span />{heat.hours.map((h) => <span key={h} className={cn("text-center text-[10px] tabular-nums", heat.closed.includes(h) ? "text-zinc-500 italic" : "text-zinc-600")}>{String(h).padStart(2, "0")}</span>)}
              {DAY_ORDER.map((d) => <React.Fragment key={d}>
                <span className="self-center text-[11px] font-semibold text-zinc-600">{DAY_NAMES[d].slice(0, 3)}</span>
                {heat.hours.map((h) => { const v = heat.averages[d][h]; return <button key={h} type="button" aria-label={`${DAY_NAMES[d]} ${clock(h)}: ${show(v, heat.unit, view.currency)} on average`} onMouseEnter={() => setCell({ day: d, hour: h })} onFocus={() => setCell({ day: d, hour: h })} onClick={() => pick(d, h)}
                  className={cn("h-8 cursor-pointer rounded-sm border border-zinc-200/70 outline-none focus-visible:ring-2 focus-visible:ring-zinc-900", cell?.day === d && cell.hour === h && "ring-2 ring-zinc-900")} style={{ background: v > 0 ? `color-mix(in oklab, var(--series-1) ${Math.round(10 + (v / max) * 90)}%, transparent)` : undefined }} />; })}
              </React.Fragment>)}
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-zinc-600"><span>0</span><span aria-hidden className="h-2 w-32 rounded" style={{ background: "linear-gradient(to right, color-mix(in oklab, var(--series-1) 10%, transparent), var(--series-1))" }} /><span>{show(max, heat.unit, view.currency)}</span></div>
        </>}
      </Panel>
    } />
  );
}
