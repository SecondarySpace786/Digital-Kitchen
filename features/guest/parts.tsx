"use client";

import React from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useGuest } from "./guest-context";

export const FIELD = "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none focus:border-amber-500";
export const CARD = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs";

export function Chip({ active, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...props}
      className={cn(
        "min-h-9 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
        active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50",
        className,
      )}
    />
  );
}

export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (value: number) => void; min?: number }) {
  const { t } = useGuest();
  const button = "rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer";
  return (
    <div className="inline-flex shrink-0 items-center rounded-xl border border-zinc-200">
      <button type="button" aria-label={t("decrease")} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}><Minus className="h-4 w-4" /></button>
      <span aria-live="polite" className="w-6 text-center text-sm font-bold"><span key={value} className="motion-pop inline-block">{value}</span></span>
      <button type="button" aria-label={t("increase")} disabled={value >= 50} onClick={() => onChange(value + 1)} className={button}><Plus className="h-4 w-4" /></button>
    </div>
  );
}

export function Row({ label, value, strong, className }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-3 text-xs", strong ? "text-sm font-bold text-zinc-900" : "text-zinc-600", className)}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
      <p className="text-sm font-semibold text-zinc-800">{title}</p>
      {children}
    </div>
  );
}

export const newRequestId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
