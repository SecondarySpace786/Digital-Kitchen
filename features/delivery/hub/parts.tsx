"use client";

import React, { useState } from "react";
import { FIELD } from "@/features/complaints/parts";
import { PERIODS } from "@/lib/finance/period";
import { cn } from "@/lib/utils";

const PILL = "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold";
const tones = {
  wait: "border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  move: "border-sky-200 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
  good: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  bad: "border-rose-200 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  plain: "border-zinc-200 bg-zinc-100 text-zinc-700",
};

function toneOf(name: string) {
  if (/DELIVERED|COMPLETED|AVAILABLE|ONLINE|SETTLED/.test(name) && !/UN/.test(name)) return tones.good;
  if (/FAIL|CANCEL|REJECT|DISPUTED|EXPIRED|UNAVAILABLE/.test(name)) return tones.bad;
  if (/WAY|PICK|ARRIV|OUT|BUSY|RETURN|ACCEPTED|ASSIGNED|RESTAURANT/.test(name)) return tones.move;
  if (/OFFLINE|BREAK|CLOSED|SCHEDULED/.test(name)) return tones.plain;
  return tones.wait;
}

export const Pill = ({ name, children }: { name: string; children: React.ReactNode }) => <span key={name} className={cn(PILL, "motion-pop", toneOf(name))}>{children}</span>;

export interface PeriodState { period: string; from: string; to: string }
/** The dates being looked at. Null while a custom period is still missing an edge. */
export function usePeriod(first = "today") {
  const [state, setState] = useState<PeriodState>({ period: first, from: "", to: "" });
  const complete = state.period !== "custom" || (!!state.from && !!state.to);
  const query: Record<string, string> | null = complete ? { period: state.period, ...(state.period === "custom" ? { from: state.from, to: state.to } : {}) } : null;
  return { state, setState, query };
}

export function PeriodPicker({ state, setState, all }: { state: PeriodState; setState: (state: PeriodState) => void; all?: boolean }) {
  const names = [...(all ? ["all"] : []), ...PERIODS];
  return (
    <>
      <select aria-label="Period" value={state.period} onChange={(e) => setState({ ...state, period: e.target.value })} className={cn(FIELD, "w-auto")}>{names.map((p) => <option key={p} value={p}>{p === "all" ? "Any date" : p.replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase())}</option>)}</select>
      {state.period === "custom" && (["from", "to"] as const).map((edge) => <input key={edge} type="date" aria-label={edge === "from" ? "From date" : "To date"} value={state[edge]} max={edge === "from" ? state.to || undefined : undefined} min={edge === "to" ? state.from || undefined : undefined} onChange={(e) => setState({ ...state, [edge]: e.target.value })} className={cn(FIELD, "w-auto")} />)}
    </>
  );
}

/** Keeps the last good answer on screen while the next one loads. */
export function useKept<T>(data: T | null) {
  const [kept, setKept] = useState(data);
  if (data && data !== kept) setKept(data);
  return data ?? kept;
}

export const Facts = ({ rows }: { rows: (readonly [string, React.ReactNode] | null | false)[] }) => (
  <dl className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-xl bg-zinc-50 p-3 text-xs min-[400px]:grid-cols-2 sm:grid-cols-3">
    {rows.flatMap((row) => (row && row[1] !== null && row[1] !== "" && row[1] !== undefined ? [<div key={row[0]} className="min-w-0"><dt className="text-[10px] text-zinc-500">{row[0]}</dt><dd className="break-words font-semibold text-zinc-800">{row[1]}</dd></div>] : []))}
  </dl>
);

export const phoneHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const whatsappHref = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;
export const directionsHref = (to: { lat: number; lng: number } | null, address: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to ? `${to.lat},${to.lng}` : address)}`;
