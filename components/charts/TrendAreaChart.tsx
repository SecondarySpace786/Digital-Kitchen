"use client";

import React, { useId, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export interface TrendPoint {
  label: string;
  value: number;
  /** Extra line shown in the tooltip, e.g. "12 orders". */
  detail?: string;
}

interface TrendAreaChartProps {
  points: TrendPoint[];
  formatValue: (value: number) => string;
  height?: number;
  className?: string;
  ariaLabel: string;
}

const TOP_HEADROOM = 0.14;

/** Builds a smooth path through points using horizontal-midpoint bezier handles. */
function smoothPath(coords: Array<[number, number]>) {
  if (coords.length === 0) return "";
  let d = `M ${coords[0][0]} ${coords[0][1]}`;
  for (let i = 1; i < coords.length; i++) {
    const [x0, y0] = coords[i - 1];
    const [x1, y1] = coords[i];
    const mx = (x0 + x1) / 2;
    d += ` C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  return d;
}

/** Single-series trend with crosshair tooltip. Plots in a 100×100 box scaled to fit. */
export function TrendAreaChart({
  points,
  formatValue,
  height = 200,
  className,
  ariaLabel,
}: TrendAreaChartProps) {
  const gradientId = useId();
  const [active, setActive] = useState<number | null>(null);

  const { coords, max } = useMemo(() => {
    const maxValue = Math.max(1, ...points.map((p) => p.value));
    const lastIndex = Math.max(1, points.length - 1);
    return {
      max: maxValue,
      coords: points.map(
        (p, i) =>
          [
            (i / lastIndex) * 100,
            100 - (p.value / maxValue) * (100 - TOP_HEADROOM * 100),
          ] as [number, number]
      ),
    };
  }, [points]);

  if (points.length === 0) return null;

  const line = smoothPath(coords);
  const area = `${line} L 100 100 L 0 100 Z`;
  const shown = active ?? points.length - 1;
  const [ax, ay] = coords[shown];

  return (
    <figure className={cn("relative select-none", className)} aria-label={ariaLabel}>
      <div className="relative" style={{ height }}>
        {/* Recessive gridlines with max/mid labels */}
        {[0, 0.5].map((fraction) => (
          <div
            key={fraction}
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-zinc-200"
            style={{ top: `${TOP_HEADROOM * 100 + fraction * (100 - TOP_HEADROOM * 100)}%` }}
          >
            <span className="absolute -top-2.5 right-0 bg-white pl-1.5 text-[10px] tabular text-zinc-400">
              {formatValue(max * (1 - fraction))}
            </span>
          </div>
        ))}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-zinc-200" />

        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-amber-500)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--color-amber-500)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${gradientId})`} className="animate-fade-in" />
          <path
            d={line}
            fill="none"
            stroke="var(--color-amber-600)"
            strokeWidth={2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            pathLength={1000}
            className="animate-draw-line"
          />
        </svg>

        {/* Crosshair + marker */}
        <div
          className="pointer-events-none absolute inset-y-0 w-px bg-zinc-300 transition-[left] duration-150"
          style={{ left: `${ax}%` }}
        />
        <span
          className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-amber-600 shadow-sm transition-[left,top] duration-150"
          style={{ left: `${ax}%`, top: `${ay}%` }}
        />
        <div
          className={cn(
            "pointer-events-none absolute z-10 -translate-y-full rounded-lg bg-zinc-900 px-2.5 py-1.5 text-white shadow-lg transition-[left,top] duration-150",
            ax > 70 ? "-translate-x-full -ml-2" : ax < 30 ? "ml-2" : "-translate-x-1/2"
          )}
          style={{ left: `${ax}%`, top: `calc(${ay}% - 10px)` }}
          role="status"
        >
          <p className="text-[10px] text-zinc-300">{points[shown].label}</p>
          <p className="text-sm font-semibold tabular">{formatValue(points[shown].value)}</p>
          {points[shown].detail && (
            <p className="text-[10px] text-zinc-300">{points[shown].detail}</p>
          )}
        </div>

        {/* Hit targets wider than the marks */}
        <div className="absolute inset-0 flex" onMouseLeave={() => setActive(null)}>
          {points.map((point, index) => (
            <button
              key={point.label}
              type="button"
              className="h-full flex-1 cursor-crosshair focus-visible:outline-none"
              aria-label={`${point.label}: ${formatValue(point.value)}${point.detail ? `, ${point.detail}` : ""}`}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
            />
          ))}
        </div>
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-zinc-500">
        {points.map((point, index) => (
          <span
            key={point.label}
            className={cn("tabular", index === shown && "font-semibold text-zinc-900")}
          >
            {point.label}
          </span>
        ))}
      </div>
    </figure>
  );
}
