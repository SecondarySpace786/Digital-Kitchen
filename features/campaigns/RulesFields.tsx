"use client";

import React from "react";
import { NumberField } from "@/features/loyalty/BenefitFields";
import { Chips } from "@/features/loyalty/shared";
import { Field, FIELD } from "@/features/complaints/parts";
import { MESSAGE_CHANNELS } from "@/lib/loyalty/campaigns";
import { CHANNEL_LABELS, CHANNELS } from "@/lib/loyalty/program";
import { FACT_FILTERS, PRESETS, type FactFilter, type Preset, type SegmentRules } from "@/lib/loyalty/segments";
import { LANGUAGES } from "./shared";

/** Describes who belongs to a segment. */
export function RulesFields({ rules, levels, onChange }: { rules: SegmentRules; levels: { id: string; name: string }[]; onChange: (rules: SegmentRules) => void }) {
  const set = (change: Partial<SegmentRules>) => {
    const next = { ...rules, ...change } as Record<string, unknown>;
    for (const [key, value] of Object.entries(next)) if (value === null || value === undefined || (Array.isArray(value) && !value.length)) delete next[key];
    onChange(next as SegmentRules);
  };
  const range = (key: FactFilter, edge: "min" | "max", value: number | null) => {
    const next = { ...rules[key], [edge]: value };
    set({ [key]: next.min == null && next.max == null ? undefined : next });
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Start from">{(p) => <select {...p} value={rules.preset ?? ""} onChange={(e) => set({ preset: (e.target.value || null) as Preset | null })} className={FIELD}><option value="">All customers</option>{Object.entries(PRESETS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</Field>
        <Field label="A customer must meet">{(p) => <select {...p} value={rules.match} onChange={(e) => set({ match: e.target.value as "ALL" | "ANY" })} className={FIELD}><option value="ALL">Every rule below</option><option value="ANY">At least one rule below</option></select>}</Field>
      </div>
      {(Object.keys(FACT_FILTERS) as FactFilter[]).map((key) => (
        <div key={key} className="grid grid-cols-2 gap-3"><NumberField label={`${FACT_FILTERS[key].label}, from`} step="any" value={rules[key]?.min} onChange={(n) => range(key, "min", n)} /><NumberField label="Up to" step="any" value={rules[key]?.max} onChange={(n) => range(key, "max", n)} /></div>
      ))}
      {levels.length > 0 && <Chips label="Membership level" options={levels.map((l) => [l.id, l.name] as const)} value={rules.levelIds ?? []} onChange={(levelIds) => set({ levelIds })} />}
      <Chips label="Language" options={LANGUAGES} value={rules.languages ?? []} onChange={(languages) => set({ languages })} />
      <Chips label="Usually orders" options={CHANNELS.map((c) => [c, CHANNEL_LABELS[c]] as const)} value={rules.preferred ?? []} onChange={(preferred) => set({ preferred })} />
      <Field label="Allows messages by">{(p) => <select {...p} value={rules.consent ?? ""} onChange={(e) => set({ consent: (e.target.value || null) as SegmentRules["consent"] })} className={FIELD}><option value="">Any or none</option>{Object.entries(MESSAGE_CHANNELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</Field>
    </div>
  );
}
