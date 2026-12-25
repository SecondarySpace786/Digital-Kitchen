"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function Section({
  title,
  icon,
  defaultOpen,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-zinc-200 bg-zinc-50">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-xs font-bold text-zinc-800 [&::-webkit-details-marker]:hidden">
        <span className="text-amber-600">{icon}</span>
        <span className="flex-1">{title}</span>
        <ChevronDown className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-zinc-200 p-4">{children}</div>
    </details>
  );
}

const TONES = {
  success: ["border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200", CheckCircle2],
  warning: ["border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200", AlertTriangle],
  error: ["border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200", XCircle],
  info: ["border-zinc-200 bg-white text-zinc-700", Info],
} as const;

export function Notice({ tone = "info", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  const [classes, Icon] = TONES[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex items-start gap-2 rounded-xl border p-3 text-xs", classes)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
    </div>
  );
}

export function Check({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-xs text-zinc-700">
      <input
        type="checkbox"
        className="mt-0.5 h-3.5 w-3.5 accent-amber-600"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export const fieldClass =
  "h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500/40";

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-[11px] font-semibold text-zinc-600">
      <span>{label}</span>
      {children}
    </label>
  );
}
