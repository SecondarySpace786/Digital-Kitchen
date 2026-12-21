import React from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "brand"
  | "accent"
  | "reserved";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** Leading status dot; `pulse` animates it for live states. */
  dot?: boolean | "pulse";
  size?: "sm" | "md";
}

const badgeStyles: Record<BadgeVariant, string> = {
  neutral: "bg-zinc-100 text-zinc-700 border-zinc-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-orange-50 text-orange-700 border-orange-200",
  danger: "bg-rose-50 text-rose-700 border-rose-200",
  info: "bg-sky-50 text-sky-700 border-sky-200",
  brand: "bg-zinc-900 text-white border-zinc-900",
  accent: "bg-amber-50 text-amber-800 border-amber-200",
  reserved: "bg-violet-50 text-violet-700 border-violet-200",
};

const dotStyles: Record<BadgeVariant, string> = {
  neutral: "bg-zinc-400",
  success: "bg-emerald-500",
  warning: "bg-orange-500",
  danger: "bg-rose-500",
  info: "bg-sky-500",
  brand: "bg-amber-400",
  accent: "bg-amber-500",
  reserved: "bg-violet-500",
};

export function Badge({
  className,
  variant = "neutral",
  dot,
  size = "md",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-medium",
        size === "sm" ? "px-2 py-px text-[11px]" : "px-2.5 py-0.5 text-xs",
        badgeStyles[variant],
        className
      )}
      {...props}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {dot === "pulse" && (
            <span
              className={cn(
                "absolute inset-0 rounded-full animate-live-ping",
                dotStyles[variant]
              )}
            />
          )}
          <span
            className={cn("relative h-1.5 w-1.5 rounded-full", dotStyles[variant])}
          />
        </span>
      )}
      {children}
    </span>
  );
}
