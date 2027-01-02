"use client";

import React from "react";
import { cn } from "@/lib/utils";

export const CARD = "rounded-2xl border border-zinc-200 bg-white p-4 text-xs shadow-xs sm:p-5";
export const SELECT = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900";

export function Card({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className={CARD}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h3 className="text-sm font-bold text-zinc-900">{title}</h3>{note && <p className="text-zinc-500">{note}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

export type Fact = [label: string, value: string, tone?: "good" | "warn" | "bad"];
const TONES = { good: "text-emerald-700 dark:text-emerald-400", warn: "text-amber-700 dark:text-amber-400", bad: "text-rose-700 dark:text-rose-400" };
export const Facts = ({ facts }: { facts: Fact[] }) => (
  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
    {facts.map(([label, value, tone]) => <div key={label} className="min-w-0"><dt className="text-zinc-500">{label}</dt><dd className={cn("font-semibold break-words text-zinc-900", tone && TONES[tone])}>{value}</dd></div>)}
  </dl>
);
export const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="grid gap-1 font-semibold text-zinc-700">{label}{children}</label>;
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-zinc-500">{children}</p>;

export const when = (value: string | null | undefined) => (value ? new Date(value).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Never");
export const size = (bytes: number | null | undefined) => (bytes == null ? "Unknown" : bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${(bytes / 1e6).toFixed(1)} MB`);
export const words = (text: string) => text.toLowerCase().replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
