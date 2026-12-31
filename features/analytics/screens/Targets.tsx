"use client";

import React, { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { show } from "@/lib/analytics/sheet";
import { TARGET_METRICS, TARGET_STATES, type TargetMetricKey, type TargetState } from "@/lib/analytics/targets";
import { TOPICS } from "@/lib/realtime/topics";
import type { TargetRow } from "@/services/analytics/targets.service";
import { Blank, Field, FIELD, Loading, NotReady, Panel, Pill, Problem, useAnalytics, useChange, type View } from "../shared";

interface Draft { id?: string; name: string; metric: TargetMetricKey; value: string; startDay: string; endDay: string }
const MOOD: Record<TargetState, "good" | "bad" | "wait" | "info" | "plain"> = { NOT_STARTED: "plain", NO_DATA: "plain", ON_TRACK: "info", BEHIND: "wait", REACHED: "good", MISSED: "bad", OVER: "bad" };

export function Targets({ view }: { view: View }) {
  const { data, error, refresh } = useAnalytics<{ ready: boolean; targets: TargetRow[]; metrics: TargetMetricKey[] }>("targets", {}, TOPICS.targets);
  const { busy, send } = useChange(refresh);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  if (!data.ready) return <NotReady />;
  const month = new Date().toLocaleDateString("en-CA", { timeZone: view.timezone }).slice(0, 7);
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const fresh = (): Draft => ({ name: "", metric: (data.metrics[0] ?? "NET_SALES") as TargetMetricKey, value: "", startDay: `${month}-01`, endDay: `${month}-${last}` });
  const set = (change: Partial<Draft>) => setDraft((d) => d && { ...d, ...change });
  const unit = draft && TARGET_METRICS[draft.metric].unit;
  return (
    <Panel title="Targets" note="Goals are compared with the same figures the reports show. For costs, waste and times a lower figure is better, so the goal is a limit." actions={<Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setDraft(fresh())}>New target</Button>}>
      {!data.targets.length ? <Blank>No targets yet. Set the first one, for example the net sales of this month.</Blank> : <ul className="grid gap-3 lg:grid-cols-2">{data.targets.map((t) => {
        const say = (v: number | null) => show(v, t.unit, view.currency);
        return <li key={t.id} className="rounded-xl border border-zinc-200 p-3 text-xs">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words font-bold text-zinc-900">{t.name}</h3><p className="text-zinc-500">{t.label}, {t.startDay} to {t.endDay}</p></div><Pill tone={MOOD[t.state]}>{TARGET_STATES[t.state]}</Pill></div>
          <p className="mt-2 text-sm"><b className="text-zinc-900 tabular-nums">{t.actual === null ? "No figure yet" : say(t.actual)}</b> <span className="text-zinc-500">{t.lowerIsBetter ? "of at most" : "of"} {say(t.value)}</span></p>
          <div role="progressbar" aria-label={t.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.max(0, t.progress ?? 0))} className="mt-1.5 h-2 rounded bg-zinc-100"><div className="h-full rounded" style={{ width: `${Math.min(100, Math.max(0, t.progress ?? 0))}%`, background: t.state === "OVER" || t.state === "MISSED" ? "var(--series-2)" : "var(--series-1)" }} /></div>
          <p className="mt-1.5 text-zinc-600">{t.progress !== null && `${t.progress}% `}{t.remaining !== null && (t.remaining < 0 ? `· ${say(-t.remaining)} over the limit` : t.remaining > 0 ? `· ${say(t.remaining)} left` : "")}{t.perDay !== null && ` · ${say(t.perDay)} a day needed`}{t.daysLeft > 0 && ` · ${t.daysLeft} ${t.daysLeft === 1 ? "day" : "days"} left`}</p>
          <div className="mt-2 flex gap-1.5"><Button size="sm" variant="outline" leftIcon={<Pencil className="h-3 w-3" />} onClick={() => setDraft({ id: t.id, name: t.name, metric: t.metric, value: String(t.value), startDay: t.startDay, endDay: t.endDay })}>Edit</Button>{removing === t.id ? <Button size="sm" variant="danger" isLoading={busy} onClick={async () => { await send("targets", "remove", { id: t.id }, "Target deleted"); setRemoving(null); }}>Delete it?</Button> : <Button size="sm" variant="ghost" leftIcon={<Trash2 className="h-3 w-3" />} onClick={() => setRemoving(t.id)}>Delete</Button>}</div>
        </li>;
      })}</ul>}
      {draft && <BottomSheet title={draft.id ? "Edit target" : "New target"} onClose={() => setDraft(null)} footer={<Button className="w-full" isLoading={busy} disabled={!draft.name.trim() || !draft.value} onClick={async () => { if (await send("targets", "save", { ...draft, name: draft.name.trim() }, "Target saved")) setDraft(null); }}>Save</Button>}>
        <div className="space-y-3">
          <Field label="Name" required>{(p) => <input {...p} className={FIELD} maxLength={80} value={draft.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
          <Field label="Figure" required>{(p) => <select {...p} className={FIELD} value={draft.metric} onChange={(e) => set({ metric: e.target.value as TargetMetricKey })}>{data.metrics.map((m) => <option key={m} value={m}>{TARGET_METRICS[m as TargetMetricKey].label}</option>)}</select>}</Field>
          <Field label={`${"lowerIsBetter" in TARGET_METRICS[draft.metric] ? "Limit" : "Goal"} (${unit === "MONEY" ? view.currency : unit === "PERCENT" ? "%" : unit === "MINUTES" ? "minutes" : unit === "RATING" ? "of 5" : "number"})`} required>{(p) => <input {...p} type="number" min={0} step="any" className={FIELD} value={draft.value} onChange={(e) => set({ value: e.target.value })} />}</Field>
          <div className="grid grid-cols-2 gap-3"><Field label="First day" required>{(p) => <input {...p} type="date" className={FIELD} value={draft.startDay} onChange={(e) => set({ startDay: e.target.value })} />}</Field><Field label="Last day" required>{(p) => <input {...p} type="date" min={draft.startDay} className={FIELD} value={draft.endDay} onChange={(e) => set({ endDay: e.target.value })} />}</Field></div>
        </div>
      </BottomSheet>}
    </Panel>
  );
}
