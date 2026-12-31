"use client";

import React, { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { RULE_KEYS, RULES } from "@/lib/analytics/alerts";
import { HEALTH_KEYS, HEALTH_PARTS } from "@/lib/analytics/health";
import { DEFAULT_SETTINGS, type AnalyticsSettings } from "@/lib/analytics/settings";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import { Check, Field, FIELD, Loading, NotReady, Problem, useAnalytics, useChange, usePage } from "./shared";

type Part = keyof AnalyticsSettings;
const TITLES: Record<Part, string> = { health: "Business health score", alerts: "Alert rules", menu: "Menu engineering rules", forecast: "Forecast settings" };
interface PartProps<K extends Part> { value: AnalyticsSettings[K]; set: (value: AnalyticsSettings[K]) => void }

const NumberBox = ({ label, value, onChange, unit }: { label: string; value: number; onChange: (value: number) => void; unit?: string }) => (
  <label className="block min-w-0 text-[11px] font-semibold text-zinc-600">{label}{unit && ` (${unit})`}<input type="number" step="any" className={cn(FIELD, "mt-1")} value={Number.isNaN(value) ? "" : value} onChange={(e) => onChange(e.target.valueAsNumber)} /></label>
);

function Health({ value, set }: PartProps<"health">) {
  const sum = Math.round(HEALTH_KEYS.reduce((s, k) => s + (value[k].weight || 0), 0) * 100) / 100;
  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-600">A part gets no points at its lowest limit and 100 at its best limit. The weights must add up to 100. Give a part the weight 0 to leave it out.</p>
      {HEALTH_KEYS.map((k) => <fieldset key={k} className="rounded-xl border border-zinc-200 p-3"><legend className="px-1 text-xs font-bold text-zinc-900">{HEALTH_PARTS[k].label}</legend><p className="mb-2 text-[11px] text-zinc-500">{HEALTH_PARTS[k].measure}</p>
        <div className="grid grid-cols-3 gap-2"><NumberBox label="Weight" unit="%" value={value[k].weight} onChange={(weight) => set({ ...value, [k]: { ...value[k], weight } })} /><NumberBox label="0 points at" unit={HEALTH_PARTS[k].unit} value={value[k].bad} onChange={(bad) => set({ ...value, [k]: { ...value[k], bad } })} /><NumberBox label="100 points at" unit={HEALTH_PARTS[k].unit} value={value[k].good} onChange={(good) => set({ ...value, [k]: { ...value[k], good } })} /></div></fieldset>)}
      <p role="status" className={cn("text-xs font-bold", sum === 100 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400")}>Weights add up to {sum}{sum === 100 ? "" : ", but must be 100"}</p>
    </div>
  );
}

const Alerts = ({ value, set }: PartProps<"alerts">) => (
  <ul className="divide-y divide-zinc-100">{RULE_KEYS.map((k) => <li key={k} className="grid gap-x-3 py-2 sm:grid-cols-[1fr_11rem] sm:items-center"><Check label={RULES[k].label} hint={RULES[k].about} checked={value[k].on} onChange={(on) => set({ ...value, [k]: { ...value[k], on } })} /><NumberBox label="Limit" unit={RULES[k].limitUnit} value={value[k].limit} onChange={(limit) => set({ ...value, [k]: { ...value[k], limit } })} /></li>)}</ul>
);

const Menu = ({ value, set }: PartProps<"menu">) => (
  <div className="grid gap-3 sm:grid-cols-2">
    <NumberBox label="Popular from this share of an even split" unit="%" value={value.popularity} onChange={(popularity) => set({ ...value, popularity })} />
    <NumberBox label="Portions a group needs before it is judged" value={value.minGroupSales} onChange={(minGroupSales) => set({ ...value, minGroupSales })} />
    <NumberBox label="A dish is new for" unit="days" value={value.newDays} onChange={(newDays) => set({ ...value, newDays })} />
    <Check label="Compare within categories" hint="A drink is then not compared with a main course" checked={value.byCategory} onChange={(byCategory) => set({ ...value, byCategory })} />
  </div>
);

function Forecast({ value, set }: PartProps<"forecast">) {
  const [day, setDay] = useState("");
  return (
    <div className="space-y-4">
      <NumberBox label="Extra safety stock on top of each ingredient's minimum" unit="%" value={value.safetyPercent} onChange={(safetyPercent) => set({ ...value, safetyPercent })} />
      <Field label="Unusual days to leave out" hint="For example a wedding order or a power cut. They are not used to learn from.">{(props) => <div className="flex gap-2"><input {...props} type="date" className={FIELD} value={day} onChange={(e) => setDay(e.target.value)} /><Button variant="outline" disabled={!day || value.excluded.includes(day)} onClick={() => { set({ ...value, excluded: [...value.excluded, day].sort() }); setDay(""); }}>Add</Button></div>}</Field>
      {value.excluded.length > 0 && <ul className="flex flex-wrap gap-1.5">{value.excluded.map((d) => <li key={d}><button type="button" aria-label={`Use ${d} again`} onClick={() => set({ ...value, excluded: value.excluded.filter((x) => x !== d) })} className="min-h-8 cursor-pointer rounded-full border border-zinc-200 px-3 text-xs text-zinc-700 hover:border-rose-300">{d} ×</button></li>)}</ul>}
    </div>
  );
}

const FORMS = { health: Health, alerts: Alerts, menu: Menu, forecast: Forecast } as { [K in Part]: React.ComponentType<PartProps<K>> };

/** Changes one part of the analytics rules. Reports use the new rules from then on; no record changes. */
export function RulesSheet<K extends Part>({ part, onClose }: { part: K; onClose: () => void }) {
  const { refresh } = usePage();
  const { data, error, refresh: again } = useAnalytics<{ ready: boolean; settings: AnalyticsSettings }>("settings", {}, TOPICS.settings);
  const [draft, setDraft] = useState<AnalyticsSettings[K] | null>(null);
  const { busy, send } = useChange(refresh);
  const value = draft ?? (data?.settings as AnalyticsSettings | undefined)?.[part];
  const Form = FORMS[part] as React.ComponentType<PartProps<K>>;
  return (
    <BottomSheet eyebrow="Rules" title={TITLES[part]} onClose={onClose} footer={
      <div className="flex flex-wrap justify-between gap-2"><Button variant="ghost" onClick={() => setDraft(DEFAULT_SETTINGS[part])}>Use the defaults</Button><Button isLoading={busy} disabled={!draft || !data?.ready} onClick={async () => { if (await send("settings", "save", { [part]: value }, "Rules saved")) onClose(); }}>Save</Button></div>
    }>
      {!value || !data ? (error ? <Problem text={error} retry={again} /> : <Loading />) : <div className="space-y-3">{!data.ready && <NotReady />}<Form value={value} set={setDraft} /></div>}
    </BottomSheet>
  );
}
