import React from "react";
import { cn } from "@/lib/utils";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";

export interface DashboardCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: {
    label: string;
    tone?: "positive" | "negative" | "neutral";
  };
  className?: string;
}

export function DashboardCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  className,
}: DashboardCardProps) {
  return (
    <div
      className={cn(
        "motion-card rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs sm:p-5 hover:border-zinc-300",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="@container min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider break-words text-zinc-500">
            {title}
          </p>
          <p className="mt-2 text-[clamp(0.875rem,11cqw,1.5rem)] leading-8 font-bold tracking-tight wrap-anywhere text-zinc-900 tabular-nums">
            <AnimatedCounter value={value} />
          </p>
        </div>
        {icon && (
          <div className="motion-card-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-100">
            {icon}
          </div>
        )}
      </div>
      {(subtitle || trend) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          {subtitle && <span className="text-zinc-500 truncate">{subtitle}</span>}
          {trend && (
            <span
              className={cn(
                "font-medium shrink-0",
                trend.tone === "positive" && "text-emerald-600",
                trend.tone === "negative" && "text-rose-600",
                (!trend.tone || trend.tone === "neutral") && "text-zinc-600"
              )}
            >
              {trend.label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
