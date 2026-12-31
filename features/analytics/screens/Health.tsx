"use client";

import React, { useState } from "react";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { HealthScore } from "@/lib/analytics/health";
import { RulesSheet } from "../RulesSheet";
import { Panel, Pill, usePage, type View } from "../shared";
import { SheetView } from "../SheetView";

const WORDS = (score: number) => (score >= 80 ? "Strong" : score >= 60 ? "Fair" : score >= 40 ? "Needs attention" : "Weak");

export function Health({ view }: { view: View }) {
  const { rights } = usePage();
  const [editing, setEditing] = useState(false);
  const health = view.sheet.extra as HealthScore;
  return (
    <>
      <SheetView view={view} before={
        <Panel title="Parts of the score" note="Longer is better. A part without enough records is left out and never counted as zero." actions={rights.configure && <Button size="sm" variant="outline" leftIcon={<Settings2 className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>Weights and limits</Button>}>
          <div className="mb-4 flex flex-wrap items-center gap-2">{health.score !== null ? <><span className="text-4xl font-bold text-zinc-900 tabular-nums">{health.score}</span><span className="text-sm text-zinc-500">of 100</span><Pill tone={health.score >= 80 ? "good" : health.score >= 40 ? "wait" : "bad"}>{WORDS(health.score)}</Pill></> : <Pill tone="plain">Not enough records for a score</Pill>}{health.state === "PROVISIONAL" && <Pill tone="info">Provisional</Pill>}</div>
          <ul className="space-y-3 text-xs">{health.parts.map((p) => <li key={p.key}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold text-zinc-800">{p.label} <span className="font-normal text-zinc-500">{p.weight}%</span></span><span className="font-bold text-zinc-900 tabular-nums">{!p.applies ? "Not used" : p.score === null ? "No figure" : `${p.score} of 100`}</span></div>
            <div aria-hidden className="mt-1 h-2 rounded bg-zinc-100"><div className="h-full rounded" style={{ width: `${p.applies ? (p.score ?? 0) : 0}%`, background: "var(--series-1)" }} /></div>
            <p className="mt-1 text-[11px] text-zinc-500">{p.measure}{p.value !== null && p.applies ? `: ${Math.round(p.value * 100) / 100}${p.unit}` : ""}{p.note ? `. ${p.note}` : ""}</p>
          </li>)}</ul>
        </Panel>
      } />
      {editing && <RulesSheet part="health" onClose={() => setEditing(false)} />}
    </>
  );
}
