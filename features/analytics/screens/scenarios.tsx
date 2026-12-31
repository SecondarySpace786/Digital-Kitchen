"use client";

import React, { useState } from "react";
import { Copy, FileText, FolderOpen, RotateCcw, Save, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import type { ScenarioInput, ScenarioKind } from "@/lib/analytics/scenarios";
import { TOPICS } from "@/lib/realtime/topics";
import { Blank, Check, downloadExport, Field, FIELD, flip, Loading, NotReady, Problem, useAnalytics, useChange } from "../shared";

export interface Scenario<K extends ScenarioKind> { id: string; name: string; kind: K; input: ScenarioInput<K>; createdByName: string; updatedAt: string }

/** Saving, opening, copying, comparing and printing, the same for every calculator. */
export function ScenarioBar<K extends ScenarioKind>({ kind, input, name, setName, current, setCurrent, onOpen, onReset, compare }: {
  kind: K; input: ScenarioInput<K>; name: string; setName: (name: string) => void; current: string | null; setCurrent: (id: string | null) => void; onOpen: (input: ScenarioInput<K>) => void; onReset: () => void;
  compare: (chosen: Scenario<K>[]) => React.ReactNode;
}) {
  const { data, error, refresh } = useAnalytics<{ ready: boolean; scenarios: Scenario<K>[] }>("scenarios", { kind }, TOPICS.scenarios);
  const { busy, send, run } = useChange(refresh);
  const [list, setList] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const saved = (data?.scenarios ?? []) as unknown as Scenario<K>[];
  const save = async (as: string | null) => { const reply = await send<{ id: string }>("scenarios", "save", { ...(as ? { id: as } : {}), kind, name: name.trim(), input }, "Scenario saved"); if (reply) setCurrent(reply.id); };
  return (
    <div className="space-y-2 print:hidden">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Scenario name" className="min-w-40 flex-1">{(p) => <input {...p} className={FIELD} maxLength={80} placeholder="For example: new price in spring" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Button size="md" isLoading={busy} disabled={!name.trim() || !data?.ready} leftIcon={<Save className="h-4 w-4" />} onClick={() => void save(current)}>{current ? "Save changes" : "Save"}</Button>
        <Button size="md" variant="outline" leftIcon={<FolderOpen className="h-4 w-4" />} onClick={() => setList(true)}>Saved{saved.length ? ` (${saved.length})` : ""}</Button>
        <Button size="md" variant="outline" disabled={busy} leftIcon={<FileText className="h-4 w-4" />} onClick={() => void run(() => downloadExport({ format: "pdf", scenario: { kind, name: name.trim() || "Scenario", input } }))}>PDF</Button>
        <Button size="md" variant="ghost" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={() => { onReset(); setCurrent(null); setName(""); }}>Reset</Button>
      </div>
      {data && !data.ready && <NotReady />}
      {list && <BottomSheet wide title="Saved scenarios" onClose={() => setList(false)}>
        {!data ? (error ? <Problem text={error} retry={refresh} /> : <Loading />) : !saved.length ? <Blank>Nothing saved yet.</Blank> : <div className="space-y-4">
          <ul className="divide-y divide-zinc-100">{saved.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><Check label={s.name} hint={s.createdByName ? `Saved by ${s.createdByName}` : undefined} checked={chosen.includes(s.id)} onChange={() => setChosen(flip(chosen, s.id))} /><span className="flex gap-1.5">
            <Button size="sm" onClick={() => { onOpen(s.input); setName(s.name); setCurrent(s.id); setList(false); }}>Open</Button><Button size="sm" variant="outline" disabled={busy} leftIcon={<Copy className="h-3 w-3" />} onClick={() => void send("scenarios", "duplicate", { id: s.id }, "Copied")}>Duplicate</Button><Button size="sm" variant="ghost" disabled={busy} aria-label={`Delete ${s.name}`} onClick={() => { if (current === s.id) setCurrent(null); void send("scenarios", "remove", { id: s.id }, "Deleted"); }}><Trash2 className="h-3.5 w-3.5" /></Button></span></li>)}</ul>
          {chosen.length < 2 ? <p className="text-xs text-zinc-500">Tick two or more to compare them.</p> : <section><h3 className="mb-2 text-xs font-bold text-zinc-900">Comparison</h3>{compare(saved.filter((s) => chosen.includes(s.id)))}</section>}
        </div>}
      </BottomSheet>}
    </div>
  );
}

/** A number the person can type freely; an empty box counts as zero. */
export function Amount({ label, value, onChange, unit, hint, min }: { label: string; value: number; onChange: (value: number) => void; unit?: string; hint?: string; min?: number }) {
  const [text, setText] = useState<string | null>(null);
  return <Field label={unit ? `${label} (${unit})` : label} hint={hint}>{(p) => <input {...p} type="number" step="any" inputMode="decimal" min={min} className={FIELD} value={text ?? String(value)} onFocus={(e) => { setText(String(value)); e.target.select(); }} onBlur={() => setText(null)} onChange={(e) => { setText(e.target.value); onChange(e.target.value === "" || Number.isNaN(e.target.valueAsNumber) ? 0 : e.target.valueAsNumber); }} />}</Field>;
}
