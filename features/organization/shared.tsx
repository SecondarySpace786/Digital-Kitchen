"use client";

import React, { useEffect } from "react";
import { Check } from "@/features/loyalty/shared";
import type { Wire } from "@/features/complaints/request";
import { Pill } from "@/features/analytics/shared";
import { useResource } from "@/features/inventory/useResource";
import type { OrgPermission } from "@/lib/organization/roles";
import { TOPICS } from "@/lib/realtime/topics";

export const OFFICE = "/dashboard/organization";
export const ORG_API = "/api/organization";
const SOURCE = { base: ORG_API, topics: TOPICS.organization };
const MINUTE = 60_000;

/** What a resource of the server sends, as it arrives here. Files are downloaded, never read. */
export type Read<R extends { read: (...args: never[]) => unknown }> = Wire<Exclude<Awaited<ReturnType<R["read"]>>, Response>>;

/** Changes in other branches send no signal to this one, so an open page looks again every minute. A hidden page rests. */
export function useEveryMinute(refresh: () => unknown) {
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) void refresh(); }, MINUTE);
    return () => clearInterval(timer);
  }, [refresh]);
}

export function useOffice<T>(name: string, query = "") {
  const resource = useResource<T>(name, query, SOURCE);
  useEveryMinute(resource.refresh);
  return resource;
}

export interface ScreenProps { currency: string; timezone: string; permissions: OrgPermission[]; params: Record<string, string> }

const TONES = { green: "good", blue: "info", violet: "info", amber: "wait", red: "bad", zinc: "plain", good: "good", info: "info", wait: "wait", bad: "bad", plain: "plain" } as const;
/** A status from one of the lists in lib/organization, in its own words and colour. */
export function StatusPill({ list, value }: { list: Record<string, { label: string; tone: keyof typeof TONES }>; value: string }) {
  const status = list[value];
  return <Pill tone={status ? TONES[status.tone] : "plain"}>{status?.label ?? value}</Pill>;
}

export const Loader = () => <div className="space-y-2" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-zinc-100" />)}</div>;

interface Place { id: string; name: string; city?: string | null; kind?: string }
export function BranchPicker({ label = "Branches", branches, value, onChange }: { label?: string; branches: readonly Place[]; value: string[]; onChange: (ids: string[]) => void }) {
  const all = branches.length > 0 && value.length === branches.length;
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-semibold text-zinc-700">{label}</legend>
      {branches.length > 1 && <Check label="All of them" checked={all} onChange={(on) => onChange(on ? branches.map((b) => b.id) : [])} />}
      <div className="grid max-h-64 gap-x-4 overflow-y-auto rounded-xl border border-zinc-200 p-2 sm:grid-cols-2">
        {branches.map((b) => <Check key={b.id} label={b.name} hint={b.kind === "WAREHOUSE" ? "Warehouse" : b.city ?? undefined} checked={value.includes(b.id)} onChange={(on) => onChange(on ? [...value, b.id] : value.filter((id) => id !== b.id))} />)}
      </div>
    </fieldset>
  );
}

export const at = (value: string | null | undefined) => (value ? new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
export const day = (value: string | null | undefined) => (value ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
