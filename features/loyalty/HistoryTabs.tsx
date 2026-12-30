"use client";

import React, { useDeferredValue, useState } from "react";
import { Download, Search } from "lucide-react";
import { Blank, CARD, FIELD, Loading, onDay, Pager, Problem, Tag, when } from "@/features/complaints/parts";
import { useFetched, type Wire } from "@/features/complaints/request";
import { ENTRY_TYPES } from "@/lib/loyalty/program";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import type { HistoryRow, listReferrals } from "@/services/loyalty/members.service";
import { LINK, Points, typeLabel } from "./shared";

type Open = (customerId: string) => void;

export function PointsHistoryTab({ mayExport, onOpen }: { mayExport: boolean; onOpen: Open }) {
  const [filters, setFilters] = useState({ search: "", type: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const used = Object.fromEntries(Object.entries(useDeferredValue(filters)).filter(([, v]) => v));
  const { data, error, refresh } = useFetched<Wire<{ total: number; rows: HistoryRow[] }>>(`/api/loyalty/history?${new URLSearchParams({ ...used, page: String(page) })}`, TOPICS.loyalty);
  const [kept, setKept] = useState(data);
  if (data && data !== kept) setKept(data);
  const list = data ?? kept;
  const set = (key: keyof typeof filters) => (event: { target: { value: string } }) => { setFilters({ ...filters, [key]: event.target.value }); setPage(1); };
  return (
    <section className={cn(CARD, "space-y-3")}>
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1"><Search className="pointer-events-none absolute top-3 left-3 h-3.5 w-3.5 text-zinc-400" /><input type="search" value={filters.search} onChange={set("search")} aria-label="Search points history" placeholder="Name, member ID, order or reason" className={cn(FIELD, "pl-8")} /></label>
        <select aria-label="Type" value={filters.type} onChange={set("type")} className={cn(FIELD, "w-auto")}><option value="">All types</option>{Object.entries(ENTRY_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        <input type="date" aria-label="From date" value={filters.from} max={filters.to || undefined} onChange={set("from")} className={cn(FIELD, "w-auto")} /><input type="date" aria-label="To date" value={filters.to} min={filters.from || undefined} onChange={set("to")} className={cn(FIELD, "w-auto")} />
        {mayExport && <a className={cn(LINK, "h-10")} href={`/api/loyalty/history?${new URLSearchParams({ ...used, format: "csv" })}`} download><Download className="h-3.5 w-3.5" />CSV</a>}
      </div>
      {error && <Problem text={error} retry={refresh} />}
      {!list ? !error && <Loading /> : !list.rows.length ? <Blank>No points movements match.</Blank> : (
        <>
          <ul className="divide-y divide-zinc-100 text-xs">
            {list.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5 sm:grid sm:grid-cols-[1fr_9rem_7rem]">
                <span className="min-w-0 flex-1"><button type="button" onClick={() => onOpen(r.customerId)} className="cursor-pointer text-left font-semibold break-words text-zinc-900 underline-offset-2 hover:underline">{r.name}</button><span className="block break-words text-zinc-500">{r.reason}{r.by && ` · ${r.by}`}</span></span>
                <span className="order-3 w-full text-zinc-500 sm:order-none sm:w-auto"><Tag>{typeLabel(r.type)}</Tag><span className="ml-2 text-[11px] sm:ml-0 sm:block">{when(r.at)}</span></span>
                <span className="shrink-0 text-right"><Points value={r.points} /><span className="block text-[11px] text-zinc-500 tabular-nums">{r.before} → {r.after}</span></span>
              </li>
            ))}
          </ul>
          <Pager page={page} size={25} total={list.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}

export function ReferralsTab({ enabled, onOpen }: { enabled: boolean; onOpen: Open }) {
  const { data, error, refresh } = useFetched<Wire<Awaited<ReturnType<typeof listReferrals>>>>("/api/loyalty/history?view=referrals", TOPICS.loyalty);
  if (error && !data) return <Problem text={error} retry={refresh} />;
  if (!data) return <Loading />;
  const LABEL: Record<string, string> = { JOINED: "Waiting for a first order", QUALIFIED: "Rewarded" };
  return (
    <div className="space-y-4">
      {!enabled && <p className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-600">Invitations are switched off. Turn them on in Settings, under Loyalty &amp; Rewards.</p>}
      <div className="grid grid-cols-3 gap-3">{([["Friends joined", data.total], ["First orders done", data.qualified], ["Points given", data.points]] as const).map(([label, value]) => <div key={label} className={cn(CARD, "p-3.5")}><p className="text-[11px] text-zinc-500">{label}</p><p className="text-lg font-bold text-zinc-900 tabular-nums">{value.toLocaleString()}</p></div>)}</div>
      <section className={CARD}>{!data.rows.length ? <Blank>Nobody has used an invitation yet. Members find their personal code in their Rewards screen.</Blank> : (
        <ul className="divide-y divide-zinc-100 text-xs">{data.rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span className="min-w-0"><button type="button" onClick={() => onOpen(r.referrerId)} className="cursor-pointer font-semibold text-zinc-900 underline-offset-2 hover:underline">{r.referrer}</button> invited <button type="button" onClick={() => onOpen(r.refereeId)} className="cursor-pointer font-semibold text-zinc-900 underline-offset-2 hover:underline">{r.referee}</button><span className="block text-[11px] text-zinc-500">{onDay(r.at)}{r.qualifiedAt && ` · first order ${onDay(r.qualifiedAt)}`}</span></span><Tag>{LABEL[r.status] ?? r.status}</Tag></li>
        ))}</ul>
      )}</section>
    </div>
  );
}
