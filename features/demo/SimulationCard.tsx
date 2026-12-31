"use client";

import Link from "next/link";
import { useState } from "react";
import { Pause, Play, Square, Zap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SIM_LIMITS, SIM_SPEEDS } from "@/lib/demo/config";
import type { DemoOverview } from "./api";
import { fieldClass, labelClass } from "./GeneratorCard";
import { useSimulationDriver } from "./useSimulationDriver";

type Simulation = NonNullable<DemoOverview["status"]>["simulation"];

interface Props {
  simulation: Simulation;
  disabled: boolean;
  onAction: (body: object) => void;
  onStepped: () => void;
}

export function SimulationCard({ simulation, disabled, onAction, onStepped }: Props) {
  const [speed, setSpeed] = useState("normal");
  const [seconds, setSeconds] = useState(10);
  const [maxEvents, setMaxEvents] = useState(100);
  const [minutes, setMinutes] = useState(15);
  const [deliveriesOnly, setDeliveriesOnly] = useState(false);
  const running = simulation.status === "RUNNING";

  useSimulationDriver(running, Math.min(simulation.intervalMs, 2000), onStepped);

  const log = simulation.log as { at: string; text: string; href: string }[];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className={labelClass}>
          Speed
          <select className={fieldClass} value={speed} onChange={(e) => setSpeed(e.target.value)}>
            {Object.entries(SIM_SPEEDS).map(([key, ms]) => (
              <option key={key} value={key}>{`${key[0].toUpperCase()}${key.slice(1)} (${ms / 1000}s)`}</option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>
        {speed === "custom" && (
          <label className={labelClass}>
            Seconds
            <input type="number" min={1} max={300} className={fieldClass} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} />
          </label>
        )}
        <label className={labelClass}>
          Event limit
          <input type="number" min={1} max={SIM_LIMITS.maxEvents} className={fieldClass} value={maxEvents} onChange={(e) => setMaxEvents(Number(e.target.value))} />
        </label>
        <label className={labelClass}>
          Stop after (min)
          <input type="number" min={1} max={SIM_LIMITS.maxMinutes} className={fieldClass} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
        </label>
      </div>

      <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700">
        <input type="checkbox" className="h-4 w-4 accent-amber-600" checked={deliveriesOnly} onChange={(e) => setDeliveriesOnly(e.target.checked)} />
        Deliveries only. Riders move along made-up routes on the live map and on the customer&apos;s page.
      </label>

      <div className="flex flex-wrap items-center gap-2">
        {simulation.status === "PAUSED" ? (
          <Button size="sm" variant="secondary" disabled={disabled} leftIcon={<Play className="h-3.5 w-3.5" />} onClick={() => onAction({ action: "resume" })}>Resume</Button>
        ) : (
          <Button size="sm" variant="secondary" disabled={disabled || running} leftIcon={<Play className="h-3.5 w-3.5" />} onClick={() => onAction({ action: "start", speed, intervalMs: seconds * 1000, maxEvents, minutes, deliveriesOnly })}>Start</Button>
        )}
        <Button size="sm" variant="outline" disabled={disabled || !running} leftIcon={<Pause className="h-3.5 w-3.5" />} onClick={() => onAction({ action: "pause" })}>Pause</Button>
        <Button size="sm" variant="outline" disabled={disabled || simulation.status === "STOPPED"} leftIcon={<Square className="h-3.5 w-3.5" />} onClick={() => onAction({ action: "stop" })}>Stop</Button>
        <Button size="sm" variant="ghost" disabled={disabled} leftIcon={<Zap className="h-3.5 w-3.5" />} onClick={() => onAction({ action: "burst", count: 25 })}>Add 25 events now</Button>
        <span role="status" className="text-xs text-zinc-500">
          {`${simulation.status.toLowerCase()} · ${simulation.events}/${simulation.maxEvents} events`}
        </span>
      </div>
      <p className="text-xs text-zinc-500">The simulation advances while this page, or any page inside the demo, stays open. Extra tabs do not duplicate events.</p>

      {log.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-500">No activity yet.</p>
      ) : (
        <ul className="max-h-56 divide-y divide-zinc-100 overflow-y-auto rounded-2xl border border-zinc-200 text-xs">
          {log.map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2">
              <Link href={entry.href} className="text-zinc-800 hover:underline">{entry.text}</Link>
              <time className="shrink-0 text-zinc-400">{new Date(entry.at).toLocaleTimeString()}</time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
