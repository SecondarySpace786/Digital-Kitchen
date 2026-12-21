"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

interface HourlyBarsProps {
  /** 24 values indexed by hour of day. */
  values: number[];
  /** Hours outside this window are hidden when they carry no data. */
  openHour?: number;
  closeHour?: number;
  currentHour?: number;
  unit?: string;
  height?: number;
}

function hourLabel(hour: number) {
  const suffix = hour >= 12 ? "p" : "a";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}${suffix}`;
}

/** Orders-per-hour column chart: shows service rhythm, highlights the current hour. */
export function HourlyBars({
  values,
  openHour = 8,
  closeHour = 23,
  currentHour,
  unit = "orders",
  height = 96,
}: HourlyBarsProps) {
  const [active, setActive] = useState<number | null>(null);
  const hours = Array.from({ length: 24 }, (_, h) => h).filter(
    (h) => (h >= openHour && h <= closeHour) || values[h] > 0
  );
  const max = Math.max(1, ...hours.map((h) => values[h] ?? 0));

  return (
    <div>
      <div
        className="flex items-end gap-[3px]"
        style={{ height }}
        onMouseLeave={() => setActive(null)}
      >
        {hours.map((hour) => {
          const value = values[hour] ?? 0;
          const isNow = hour === currentHour;
          const isActive = hour === active;
          return (
            <button
              key={hour}
              type="button"
              aria-label={`${hourLabel(hour)}: ${value} ${unit}`}
              onMouseEnter={() => setActive(hour)}
              onFocus={() => setActive(hour)}
              onBlur={() => setActive(null)}
              className="group relative flex h-full flex-1 items-end focus-visible:outline-none"
            >
              <span
                className={cn(
                  "w-full rounded-t-[4px] animate-bar-grow transition-colors",
                  value === 0
                    ? "bg-zinc-100"
                    : isNow || isActive
                    ? "bg-amber-600"
                    : "bg-amber-400"
                )}
                style={{ height: `${value === 0 ? 4 : Math.max(8, (value / max) * 100)}%` }}
              />
              {isActive && (
                <span className="absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-[11px] font-medium text-white shadow-lg">
                  {hourLabel(hour)} · {value} {unit}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] tabular text-zinc-400">
        <span>{hourLabel(hours[0] ?? openHour)}</span>
        <span>{hourLabel(hours[Math.floor(hours.length / 2)] ?? 12)}</span>
        <span>{hourLabel(hours[hours.length - 1] ?? closeHour)}</span>
      </div>
    </div>
  );
}
