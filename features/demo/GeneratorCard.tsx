"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { COUNT_LIMITS, countsFor, PRESET_KEYS, RANGE_DAYS, type DemoCounts, type PresetKey } from "@/lib/demo/config";

export const fieldClass = "h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500/40";
export const labelClass = "space-y-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500";

export interface GenerateOptions {
  preset: PresetKey;
  counts?: Partial<DemoCounts>;
  range: string;
  days?: number;
  seed: string;
  modules?: string[];
}

interface Props {
  modules: { id: string; label: string }[];
  disabled: boolean;
  onGenerate: (options: GenerateOptions) => void;
}

export function GeneratorCard({ modules, disabled, onGenerate }: Props) {
  const [preset, setPreset] = useState<PresetKey>("medium");
  const [range, setRange] = useState("90d");
  const [days, setDays] = useState(60);
  const [seed, setSeed] = useState("tableos-demo");
  const [custom, setCustom] = useState<Partial<DemoCounts>>({});
  const [skipped, setSkipped] = useState<string[]>([]);
  const chosen = modules.map((m) => m.id).filter((id) => !skipped.includes(id));
  const span = range === "custom" ? days : RANGE_DAYS[range as keyof typeof RANGE_DAYS];
  const counts = { ...countsFor(preset, span), ...custom };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={labelClass}>
          Size
          <select className={fieldClass} value={preset} onChange={(e) => { setPreset(e.target.value as PresetKey); setCustom({}); }}>
            {PRESET_KEYS.map((key) => (
              <option key={key} value={key}>{`${key[0].toUpperCase()}${key.slice(1)} (${countsFor(key, span).orders.toLocaleString()} orders)`}</option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          History
          <select className={fieldClass} value={range} onChange={(e) => setRange(e.target.value)}>
            {Object.entries(RANGE_DAYS).map(([key, value]) => (
              <option key={key} value={key}>{value === 1 ? "Today" : `Last ${value} days`}</option>
            ))}
            <option value="custom">Custom</option>
          </select>
          {range === "custom" && (
            <input type="number" aria-label="Days of history" min={1} max={730} className={fieldClass} value={days} onChange={(e) => setDays(Number(e.target.value))} />
          )}
        </label>
        <label className={labelClass}>
          Seed
          <input className={fieldClass} value={seed} maxLength={60} onChange={(e) => setSeed(e.target.value)} />
        </label>
      </div>

      <details className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 text-xs">
        <summary className="cursor-pointer font-semibold text-zinc-700">Custom counts and modules</summary>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {(Object.keys(COUNT_LIMITS) as (keyof DemoCounts)[]).map((key) => (
            <label key={key} className={labelClass}>
              {key === "menuItems" ? "Dishes" : key}
              <input
                type="number"
                className={fieldClass}
                min={COUNT_LIMITS[key][0]}
                max={COUNT_LIMITS[key][1]}
                value={counts[key]}
                onChange={(e) => setCustom({ ...custom, [key]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {modules.map((module) => (
            <label key={module.id} className="flex items-center gap-1.5 text-zinc-700">
              <input
                type="checkbox"
                className="accent-amber-600"
                checked={!skipped.includes(module.id)}
                onChange={() => setSkipped(skipped.includes(module.id) ? skipped.filter((id) => id !== module.id) : [...skipped, module.id])}
              />
              {module.label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-zinc-500">A module that others depend on is always included.</p>
      </details>

      <Button
        variant="secondary"
        size="sm"
        leftIcon={<Sparkles className="h-3.5 w-3.5" />}
        disabled={disabled || !chosen.length}
        onClick={() => onGenerate({ preset, counts: custom, range: range === "custom" ? "90d" : range, days: range === "custom" ? days : undefined, seed, modules: skipped.length ? chosen : undefined })}
      >
        {skipped.length ? "Generate selected data" : "Generate complete data"}
      </Button>
    </div>
  );
}
