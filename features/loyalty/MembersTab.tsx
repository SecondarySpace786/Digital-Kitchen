"use client";

import React, { useDeferredValue, useState } from "react";
import { Download, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Blank, CARD, FIELD, Loading, onDay, Pager, Problem, Tag } from "@/features/complaints/parts";
import { call, useFetched, type Wire } from "@/features/complaints/request";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { Catalog } from "@/services/loyalty/catalog.service";
import type { MemberRow } from "@/services/loyalty/members.service";
import { LINK, useAction } from "./shared";
import type { listCandidates } from "@/services/loyalty/members.service";

type Found = Awaited<ReturnType<typeof listCandidates>>;

function Enroll({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const { data, error, refresh } = useFetched<Found>(`/api/loyalty/members?view=candidates&search=${encodeURIComponent(useDeferredValue(query))}`, []);
  const { busy, run } = useAction();
  return (
    <Modal open onClose={onClose} title="Add a member" description="Choose a customer who is not a member yet. Customers also join by themselves with their first finished order, if your settings allow it.">
      <div className="space-y-3 text-xs">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search customers" placeholder="Name, phone or email" className={FIELD} />
        {error && <Problem text={error} retry={refresh} />}
        <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">
          {data?.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2"><span className="min-w-0"><b className="block break-words text-zinc-900">{c.name ?? "Customer"}</b><span className="break-all text-zinc-500">{c.phone ?? c.email}</span></span>
              <Button size="sm" disabled={busy} onClick={() => void run(() => call("/api/loyalty/members", "POST", { action: "enroll", customerId: c.id }), "Member added").then((ok) => ok && onDone(c.id))}>Add</Button></li>
          ))}
          {data?.length === 0 && <li className="px-3 py-4 text-center text-zinc-500">No customers without a membership match.</li>}
        </ul>
      </div>
    </Modal>
  );
}

const EMPTY = { search: "", level: "", status: "", minPoints: "", maxPoints: "", from: "", to: "", sort: "recent" };

export function MembersTab({ catalog, card, mayManage, mayExport, onOpen }: { catalog: Wire<Catalog>; card: string; mayManage: boolean; mayExport: boolean; onOpen: (id: string) => void }) {
  const [filters, setFilters] = useState({ ...EMPTY, search: card });
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const used = Object.fromEntries(Object.entries(useDeferredValue(filters)).filter(([, v]) => v));
  const { data, error, refresh } = useFetched<Wire<{ total: number; pages: number; rows: MemberRow[] }>>(`/api/loyalty/members?${new URLSearchParams({ ...used, page: String(page) })}`, TOPICS.loyalty);
  const [kept, setKept] = useState(data);
  if (data && data !== kept) setKept(data);
  const list = data ?? kept;
  const set = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) => { setFilters({ ...filters, [key]: event.target.value }); setPage(1); };
  const money = (value: number) => formatCurrency(value, catalog.restaurant.currency);
  const levels = catalog.levels;
  const badge = (row: Wire<MemberRow>) => (
    <span className="flex flex-wrap gap-1">{row.level && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-700"><span aria-hidden className="h-2 w-2 rounded-full" style={{ background: row.level.color }} />{row.level.name}</span>}{row.status !== "ACTIVE" && <Tag>Paused</Tag>}</span>
  );

  return (
    <section className={cn(CARD, "space-y-3")}>
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1"><Search className="pointer-events-none absolute top-3 left-3 h-3.5 w-3.5 text-zinc-400" /><input type="search" value={filters.search} onChange={set("search")} aria-label="Search members" placeholder="Name, member ID, phone, email, or scan a card" className={cn(FIELD, "pl-8")} /></label>
        <select aria-label="Level" value={filters.level} onChange={set("level")} className={cn(FIELD, "w-auto")}><option value="">All levels</option>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="NONE">No level</option></select>
        <select aria-label="Status" value={filters.status} onChange={set("status")} className={cn(FIELD, "w-auto")}><option value="">Any status</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Paused</option></select>
        <select aria-label="Sort" value={filters.sort} onChange={set("sort")} className={cn(FIELD, "w-auto")}><option value="recent">Newest first</option><option value="points">Most points</option><option value="name">Name</option></select>
        {mayExport && <a className={cn(LINK, "h-10")} href={`/api/loyalty/members?${new URLSearchParams({ ...used, format: "csv" })}`} download><Download className="h-3.5 w-3.5" />CSV</a>}
        <Button size="sm" className="h-10" onClick={() => setAdding(true)} leftIcon={<UserPlus className="h-3.5 w-3.5" />}>Add member</Button>
      </div>
      <details className="text-xs text-zinc-600" open={!!(filters.from || filters.to || filters.minPoints || filters.maxPoints) || undefined}>
        <summary className="inline-flex min-h-8 cursor-pointer items-center font-semibold">More filters</summary>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label>Joined from<input type="date" value={filters.from} max={filters.to || undefined} onChange={set("from")} className={cn(FIELD, "mt-1")} /></label><label>Joined until<input type="date" value={filters.to} min={filters.from || undefined} onChange={set("to")} className={cn(FIELD, "mt-1")} /></label>
          <label className="w-28">Points from<input type="number" min={0} value={filters.minPoints} onChange={set("minPoints")} className={cn(FIELD, "mt-1")} /></label><label className="w-28">Points up to<input type="number" min={0} value={filters.maxPoints} onChange={set("maxPoints")} className={cn(FIELD, "mt-1")} /></label>
          <Button size="sm" variant="outline" className="h-10" onClick={() => { setFilters(EMPTY); setPage(1); }}>Clear filters</Button>
        </div>
      </details>
      {error && <Problem text={error} retry={refresh} />}
      {!list ? !error && <Loading /> : !list.rows.length ? <Blank>No members match.</Blank> : (
        <>
          <ul className="space-y-2 md:hidden">
            {list.rows.map((m) => (
              <li key={m.customerId}><button type="button" onClick={() => onOpen(m.customerId)} className="w-full cursor-pointer rounded-xl border border-zinc-200 p-3 text-left text-xs hover:border-amber-300">
                <span className="flex items-start justify-between gap-2"><b className="min-w-0 break-words text-zinc-900">{m.name ?? "Customer"}</b><b className="shrink-0 text-amber-700">{m.points.toLocaleString()} pts</b></span>
                <span className="mt-0.5 block font-mono text-[11px] text-zinc-500">{m.number}</span><span className="mt-1 flex items-center justify-between gap-2">{badge(m)}<span className="text-zinc-500">{m.orders} orders · {money(m.spend)}</span></span>
              </button></li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-zinc-100 text-[11px] text-zinc-500">{["Member", "Contact", "Level", "Points", "Orders", "Spent", "Last order", "Joined"].map((h) => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {list.rows.map((m) => (
                  <tr key={m.customerId} onClick={() => onOpen(m.customerId)} className="cursor-pointer hover:bg-zinc-50">
                    <td className="py-2.5 pr-3"><button type="button" className="cursor-pointer text-left font-semibold text-zinc-900 underline-offset-2 hover:underline">{m.name ?? "Customer"}</button><span className="block font-mono text-[11px] text-zinc-500">{m.number}</span></td>
                    <td className="max-w-48 py-2.5 pr-3 break-words text-zinc-600">{m.phone ?? m.email}</td><td className="py-2.5 pr-3">{badge(m)}</td>
                    <td className="py-2.5 pr-3 font-bold tabular-nums">{m.points.toLocaleString()}{m.heldPoints > 0 && <span className="block text-[10px] font-normal text-zinc-500">{m.heldPoints} set aside</span>}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{m.orders}</td><td className="py-2.5 pr-3 tabular-nums">{money(m.spend)}</td><td className="py-2.5 pr-3">{m.lastOrderAt ? onDay(m.lastOrderAt) : "–"}</td><td className="py-2.5">{onDay(m.joinedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} size={20} total={list.total} onPage={setPage} />
        </>
      )}
      {adding && <Enroll onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); void refresh(); if (mayManage) onOpen(id); }} />}
    </section>
  );
}
