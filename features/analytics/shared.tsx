"use client";

import React, { createContext, useContext } from "react";
import { useAction } from "@/features/loyalty/shared";
import { call, useFetched, type Wire } from "@/features/complaints/request";
import { PERIODS } from "@/lib/finance/period";
import type { Drill } from "@/lib/analytics/sheet";
import { TOPICS } from "@/lib/realtime/topics";
import type { OpenTab } from "@/services/analytics/sheets.service";

export type View = Wire<OpenTab>;
export { CARD, FIELD, Blank, Field, Loading, Problem } from "@/features/complaints/parts";
export { Check, Chips, flip, LINK } from "@/features/loyalty/shared";
export { call, useFetched, type Wire } from "@/features/complaints/request";

const API = "/api/analytics";
type TopicList = Parameters<typeof useFetched>[1];

export const useAnalytics = <T,>(name: string, query: Record<string, string> | null = {}, topics: TopicList = TOPICS.analytics) =>
  useFetched<Wire<T>>(query && `${API}/${name}${Object.keys(query).length ? `?${new URLSearchParams(query)}` : ""}`, topics);

/** Sends one change and reports how it went. Resolves to the answer, or null when it failed. */
export function useChange(refresh?: () => unknown) {
  const { busy, run } = useAction();
  const send = async <T,>(resource: string, action: string, data: unknown, done?: string): Promise<T | null> => {
    let reply: T | null = null;
    const ok = await run(async () => { reply = await call<T>(`${API}/${resource}`, "POST", { action, data }); }, done);
    if (ok) await refresh?.();
    return ok ? (reply ?? ({} as T)) : null;
  };
  return { busy, send, run };
}

/** Saves a file from the server. A failure arrives as the server's own message. */
export async function downloadFile(url: string, body?: unknown) {
  const response = await fetch(url, { cache: "no-store", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error?.message ?? "The file could not be made. Try again.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "report";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
export const downloadExport = (body: unknown) => downloadFile(`${API}/export`, body);

export const periodName = (key: string) => key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
export { PERIODS };

export interface PageContext {
  view: View | null;
  /** The address: read a choice, or change one so that refresh and the back button keep it. */
  params: URLSearchParams;
  go: (change: Record<string, string | null>) => void;
  open: (drill: Drill, title?: string) => void;
  refresh: () => unknown;
  rights: Rights;
}
/** What the buttons need to know. The server checks every action again. */
export interface Rights { configure: boolean; colleagues: boolean; purchase: boolean; review: boolean; costs: boolean }

export const AnalyticsContext = createContext<PageContext | null>(null);
export function usePage() {
  const context = useContext(AnalyticsContext);
  if (!context) throw new Error("usePage needs the analytics page around it.");
  return context;
}

export const Panel = ({ title, note, actions, children }: { title: string; note?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) => (
  <section className="min-w-0 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h2 className="text-sm font-bold text-zinc-900">{title}</h2>{note && <p className="mt-0.5 max-w-prose text-[11px] text-zinc-500">{note}</p>}</div>{actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}</div>
    <div className="mt-3">{children}</div>
  </section>
);

const PILL = "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold";
const TONES = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300", bad: "border-rose-200 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  wait: "border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300", info: "border-sky-200 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300", plain: "border-zinc-200 bg-zinc-100 text-zinc-700",
};
export const Pill = ({ tone = "plain", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) => <span className={`${PILL} ${TONES[tone]}`}>{children}</span>;

export const NotReady = () => <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">One database step is left. Saving works after <code>prisma/phase09.sql</code> has been applied. All figures can be read until then.</p>;
