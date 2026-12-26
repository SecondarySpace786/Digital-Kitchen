"use client";

import React, { useState } from "react";
import { OverviewCard } from "@/features/dashboard/OverviewCard";
import { chartHours, formatHourShort } from "@/lib/service-period";
import { cn } from "@/lib/utils";

interface HourlyRhythmCardProps {
  hourlyOrders: number[];
  openingTime: string | null;
  closingTime: string | null;
  currentHour: number;
  className?: string;
}

export function HourlyRhythmCard({
  hourlyOrders,
  openingTime,
  closingTime,
  currentHour,
  className,
}: HourlyRhythmCardProps) {
  const [activeHour, setActiveHour] = useState<number | null>(null);
  const hours = chartHours(hourlyOrders, openingTime, closingTime);
  const max = Math.max(1, ...hours.map((hour) => hourlyOrders[hour] ?? 0));
  const axisHours = [hours[0], hours[Math.floor(hours.length / 2)], hours[hours.length - 1]];

  return (
    <OverviewCard
      className={className}
      title="Today's Rhythm"
      description="Orders placed per hour"
    >
      <div className="flex h-full flex-col justify-end">
        <div className="flex h-28 items-stretch gap-[3px]" onMouseLeave={() => setActiveHour(null)}>
          {hours.map((hour, index) => {
            const orders = hourlyOrders[hour] ?? 0;
            const label = `${formatHourShort(hour)} · ${orders} ${orders === 1 ? "order" : "orders"}`;
            const isActive = hour === activeHour;
            return (
              <button
                key={hour}
                type="button"
                aria-label={label}
                onMouseEnter={() => setActiveHour(hour)}
                onClick={() => setActiveHour(hour)}
                onFocus={() => setActiveHour(hour)}
                onBlur={() => setActiveHour(null)}
                className="relative flex min-w-0 flex-1 items-end"
              >
                <span
                  className={cn(
                    "motion-bar w-full rounded-t",
                    orders === 0
                      ? "bg-zinc-200/70 dark:bg-zinc-700/70"
                      : hour === currentHour || isActive
                        ? "bg-amber-600"
                        : "bg-amber-400"
                  )}
                  style={{ height: orders === 0 ? 4 : `${Math.max(8, (orders / max) * 100)}%`, "--i": index / 2 } as React.CSSProperties}
                />
                {isActive && (
                  <span
                    className={cn(
                      "motion-pop pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-[11px] font-medium text-white shadow-lg",
                      index < 3 ? "left-0" : index > hours.length - 4 ? "right-0" : "left-1/2 -translate-x-1/2"
                    )}
                  >
                    {label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 flex justify-between text-[10px] text-zinc-400">
          {axisHours.map((hour, index) => (
            <span key={index}>{formatHourShort(hour)}</span>
          ))}
        </div>
      </div>
    </OverviewCard>
  );
}
