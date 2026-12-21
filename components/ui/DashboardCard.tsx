import React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DashboardCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  trend?: {
    label: string;
    tone?: "positive" | "negative" | "neutral";
  };
  /** Optional tiny series drawn under the value. */
  sparkline?: number[];
  footer?: React.ReactNode;
  className?: string;
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const step = 100 / (values.length - 1);
  const coords = values.map((v, i) => `${i * step},${30 - (v / max) * 26}`);
  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className="h-8 w-full"
      aria-hidden="true"
    >
      <polyline
        points={`0,32 ${coords.join(" ")} 100,32`}
        fill="var(--color-amber-500)"
        fillOpacity={0.12}
        stroke="none"
      />
      <polyline
        points={coords.join(" ")}
        fill="none"
        stroke="var(--color-amber-600)"
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const TREND_STYLE = {
  positive: { className: "text-emerald-700 bg-emerald-50", Icon: ArrowUpRight },
  negative: { className: "text-rose-700 bg-rose-50", Icon: ArrowDownRight },
  neutral: { className: "text-zinc-600 bg-zinc-100", Icon: Minus },
} as const;

export function DashboardCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  sparkline,
  footer,
  className,
}: DashboardCardProps) {
  const trendStyle = TREND_STYLE[trend?.tone ?? "neutral"];
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-zinc-300 hover:shadow-sm sm:p-5",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-[13px] font-medium text-zinc-500">{title}</p>
        {icon && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500 [&_svg]:h-4 [&_svg]:w-4">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="text-[26px] leading-none font-semibold tracking-tight text-zinc-900 tabular">
          {value}
        </p>
        {trend && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
              trendStyle.className
            )}
          >
            <trendStyle.Icon className="h-3 w-3" />
            {trend.label}
          </span>
        )}
      </div>
      {sparkline && (
        <div className="mt-3">
          <Sparkline values={sparkline} />
        </div>
      )}
      {(subtitle || footer) && (
        <div className="mt-auto pt-3 text-xs text-zinc-500">
          {subtitle && <p className="truncate">{subtitle}</p>}
          {footer}
        </div>
      )}
    </div>
  );
}
