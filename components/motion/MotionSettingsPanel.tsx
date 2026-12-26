"use client";

import { useState } from "react";
import { Play, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  DEFAULT_PREFERENCES,
  LOADER_DURATIONS,
  MOTION_FEATURES,
  REDUCED_MODES,
  SPEED_SCALE,
  type MotionFeature,
  type MotionPreferences,
} from "@/lib/motion/preferences";
import { cn } from "@/lib/utils";
import { AnimatedCounter } from "./AnimatedCounter";
import { useMotionPreferences } from "./MotionProvider";
import { savePreferences } from "./motionStore";

const FEATURE_LABELS: Record<MotionFeature, string> = {
  sidebar: "Sidebar animations",
  loader: "Page loader animations",
  counters: "Number counting",
  cards: "Card entrance animations",
  charts: "Chart animations",
  pages: "Page transitions",
  buttons: "Button micro-interactions",
  notifications: "Notification animations",
  shimmer: "Skeleton shimmer",
};

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 px-3 py-2.5">
      <span className="text-xs font-semibold text-zinc-800">{label}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-amber-500/50", checked ? "bg-amber-600" : "bg-zinc-300")}
      >
        <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-[#fff] transition-all", checked ? "left-4.5" : "left-0.5")} />
      </span>
    </label>
  );
}

function Choices<T extends string | number>({
  label,
  options,
  value,
  format,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  format: (option: T) => string;
  onChange: (next: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-semibold text-zinc-800">{label}</span>
      <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
            className={cn("cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold", option === value ? "bg-amber-600 text-[#fff]" : "text-zinc-600")}
          >
            {format(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Replays from the start each time `run` changes. */
function Preview({ run }: { run: number }) {
  return (
    <div key={run} className="motion-stagger grid grid-cols-3 gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3" aria-hidden>
      <div className="motion-card rounded-xl border border-zinc-200 bg-white p-3">
        <p className="text-[10px] font-semibold uppercase text-zinc-500">Sales</p>
        <p className="mt-1 text-sm font-bold text-zinc-900">
          <AnimatedCounter value="25,750.50" />
        </p>
      </div>
      <div className="flex h-20 items-end gap-1.5 rounded-xl border border-zinc-200 bg-white p-3">
        {[35, 60, 45, 85, 70].map((height, index) => (
          <span key={height} className="motion-bar flex-1 rounded-t bg-amber-500" style={{ height: `${height}%`, "--i": index } as React.CSSProperties} />
        ))}
      </div>
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white p-3">
        <Sparkles className="motion-pop h-6 w-6 text-amber-600" />
        <span className="motion-dots text-amber-600">
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
}

/** Personal motion preferences, saved per account on this device. */
export function MotionSettingsPanel() {
  const prefs = useMotionPreferences();
  const [run, setRun] = useState(0);
  const update = (patch: Partial<MotionPreferences>) => {
    savePreferences({ ...prefs, ...patch });
    setRun((count) => count + 1);
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-500">
        Saved for your account on this device and applied immediately. For the quickest navigation during service, pick
        a 0.5s loader or turn the loader off.
      </p>
      <Preview run={run} />
      <Switch label="Enable animations" checked={prefs.enabled} onChange={(enabled) => update({ enabled })} />
      <Choices label="Animation speed" options={Object.keys(SPEED_SCALE) as (keyof typeof SPEED_SCALE)[]} value={prefs.speed} format={(s) => s[0].toUpperCase() + s.slice(1)} onChange={(speed) => update({ speed })} />
      <Choices label="Page loader duration" options={LOADER_DURATIONS} value={prefs.loaderDuration} format={(ms) => `${ms / 1000}s`} onChange={(loaderDuration) => update({ loaderDuration })} />
      <Choices label="Reduced motion" options={REDUCED_MODES} value={prefs.reducedMotion} format={(m) => (m === "system" ? "System" : m.toUpperCase())} onChange={(reducedMotion) => update({ reducedMotion })} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {MOTION_FEATURES.map((feature) => (
          <Switch
            key={feature}
            label={FEATURE_LABELS[feature]}
            checked={prefs.features[feature]}
            onChange={(on) => update({ features: { ...prefs.features, [feature]: on } })}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setRun(run + 1)} leftIcon={<Play className="h-3.5 w-3.5" />}>
          Replay preview
        </Button>
        <Button size="sm" variant="outline" onClick={() => update(DEFAULT_PREFERENCES)} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
          Restore defaults
        </Button>
      </div>
    </div>
  );
}
