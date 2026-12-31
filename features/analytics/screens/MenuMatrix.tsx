"use client";

import React, { useState } from "react";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { QUADRANTS, type Quadrant } from "@/lib/analytics/menu-engineering";
import { show } from "@/lib/analytics/sheet";
import { cn } from "@/lib/utils";
import { RulesSheet } from "../RulesSheet";
import { Check, Panel, usePage, type View } from "../shared";
import { SheetView } from "../SheetView";

interface Point { id: string; name: string; group: string; quadrant: Quadrant; share: number; contribution: number; quantity: number }
interface Limit { group: string; share: number; contribution: number }
const CORNERS: [Quadrant, string][] = [["PUZZLE", "left-2 top-2"], ["STAR", "right-2 top-2 text-right"], ["DOG", "left-2 bottom-2"], ["PLOWHORSE", "right-2 bottom-2 text-right"]];

/** Every dish against its own dividing lines: right means popular in its group, up means it earns more than its group. */
export function MenuMatrix({ view }: { view: View }) {
  const { go, open, rights } = usePage();
  const [editing, setEditing] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const { points, thresholds, rules } = view.sheet.extra as { points: Point[]; thresholds: Limit[]; rules: { byCategory: boolean } };
  // Distance from the group's own lines, squeezed into -1 to 1, so dishes of different groups can share one chart.
  const place = (value: number, line: number) => { const ratio = line > 0 ? value / line : value > 0 ? 2 : 0; return Math.max(-1, Math.min(1, (ratio - 1) / (ratio > 1 ? 1.5 : 1))); };
  const placed = points.flatMap((p) => { const line = thresholds.find((t) => t.group === p.group) ?? thresholds[0]; return line ? [{ ...p, x: 50 + place(p.share, line.share) * 45, y: 50 - place(p.contribution, line.contribution) * 45 }] : []; });
  const shown = placed.find((p) => p.id === over);
  return (
    <>
      <SheetView view={view} before={
        <Panel title="Popularity and earnings" note="Each dot is a dish, placed against the dividing lines of its own group. Select one to see how it performs."
          actions={<><Check label="Compare within categories" checked={rules.byCategory} onChange={(on) => go({ byCategory: on ? "1" : "0" })} />{rights.configure && <Button size="sm" variant="outline" leftIcon={<Settings2 className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>Rules</Button>}</>}>
          {!placed.length ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-10 text-center text-xs text-zinc-500">No dish can be judged yet. A dish needs a known cost and enough sales in its group.</p> : <>
            <p role="status" className="mb-2 min-h-9 text-xs text-zinc-600">{shown ? <><b className="text-zinc-900">{shown.name}</b> ({QUADRANTS[shown.quadrant].label}): {shown.quantity} sold, {show(shown.share, "PERCENT")} of its group, earns {show(shown.contribution, "MONEY", view.currency)} per portion</> : "Point at a dot to read it."}</p>
            <div className="flex gap-1.5">
              <span className="[writing-mode:vertical-rl] rotate-180 self-center text-[11px] text-zinc-600">Earns more per portion →</span>
              <div className="relative h-80 min-w-0 flex-1 rounded-xl border border-zinc-200">
                <span aria-hidden className="absolute inset-y-0 left-1/2 border-l border-dashed border-zinc-400" /><span aria-hidden className="absolute inset-x-0 top-1/2 border-t border-dashed border-zinc-400" />
                {CORNERS.map(([q, at]) => <span key={q} className={cn("pointer-events-none absolute max-w-[45%] text-[11px] font-bold text-zinc-600", at)}>{QUADRANTS[q].label}<span className="block text-[10px] font-normal max-sm:hidden">{QUADRANTS[q].meaning}</span></span>)}
                {placed.map((p) => <button key={p.id} type="button" aria-label={`${p.name}, ${QUADRANTS[p.quadrant].label}`} onMouseEnter={() => setOver(p.id)} onMouseLeave={() => setOver(null)} onFocus={() => setOver(p.id)} onBlur={() => setOver(null)} onClick={() => open({ list: "dish", params: { id: p.id } }, p.name)}
                  className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-zinc-900" style={{ left: `${p.x}%`, top: `${p.y}%` }}><span className={cn("rounded-full border-2 border-white transition-[width,height] dark:border-zinc-900", over === p.id ? "h-4.5 w-4.5" : "h-3 w-3")} style={{ background: "var(--series-1)" }} /></button>)}
              </div>
            </div>
            <p className="mt-1 text-center text-[11px] text-zinc-600">Sells more →</p>
          </>}
        </Panel>
      } />
      {editing && <RulesSheet part="menu" onClose={() => setEditing(false)} />}
    </>
  );
}
