"use client";

import React, { useDeferredValue, useState } from "react";
import { Download, LayoutGrid, Plus, Search, Table2 } from "lucide-react";
import Link from "next/link";
import { Blank, CARD, FIELD, Loading, Pager, Problem, when } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { LINK } from "@/features/loyalty/shared";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { DeliveryCard, DeliveryList } from "@/services/delivery/board.service";
import type { RiderList } from "@/services/delivery/riders.service";
import { PeriodPicker, Pill, useKept } from "./parts";

type Go = (change: Record<string, string | null>) => void;
const OPEN_GROUPS = [["active", "All active"], ["new", "New"], ["approval", "Awaiting approval"], ["preparing", "Preparing"], ["ready", "Ready"], ["awaiting_rider", "Awaiting rider"], ["assigned", "Assigned"], ["out", "Out for delivery"], ["late", "Late"], ["decide", "Needs a decision"], ["scheduled", "Scheduled"], ["unpaid", "Delivered, not paid"], ["delivered", "Delivered"], ["failed", "Failed"], ["cancelled", "Cancelled"], ["all", "All orders"]] as const;
const PAST_GROUPS = [["closed", "All finished"], ["delivered", "Delivered"], ["failed", "Failed"], ["cancelled", "Cancelled"]] as const;
const SORTS = [["newest", "Newest first"], ["oldest", "Oldest first"], ["due", "Due first"], ["amount", "Largest first"], ["customer", "Customer"]] as const;

const dueText = (o: DeliveryCard) => (o.deliveredAt ? `Delivered ${when(o.deliveredAt)}` : o.startsAt ? `Kitchen starts ${when(o.startsAt)}` : o.promisedTo ? `Due ${when(o.promisedTo)}` : when(o.createdAt));

/** The order list. The address keeps every filter, so a link or a refresh shows the same orders. */
export function OrdersTab({ params, go, past, mayCreate }: { params: URLSearchParams; go: Go; past?: boolean; mayCreate?: boolean }) {
  const groups: readonly (readonly [string, string])[] = past ? PAST_GROUPS : OPEN_GROUPS;
  const group = groups.find(([id]) => id === params.get("group"))?.[0] ?? groups[0][0];
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [table, setTable] = useState(!!past);
  const period = { period: params.get("period") ?? "all", from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const page = Number(params.get("page")) || 1;
  const query = new URLSearchParams(Object.entries({ group, search: useDeferredValue(search), sort: params.get("sort") ?? "newest", riderId: params.get("rider") ?? "", zone: params.get("zone") ?? "", payment: params.get("payment") ?? "", ...(period.period === "custom" && !(period.from && period.to) ? {} : period) }).filter(([, v]) => v));
  const { data, error, loading, refresh } = useFetched<DeliveryList>(`/api/delivery/orders?${query}&page=${page}`, TOPICS.delivery);
  const { data: riders } = useFetched<RiderList>("/api/delivery/team", []);
  const list = useKept(data);
  const set = (key: string) => (event: { target: { value: string } }) => go({ [key]: event.target.value || null, page: null });
  const money = (value: number) => formatCurrency(value, list?.currency ?? "PKR");
  const open = (id: string) => go({ open: id });
  const cards = (rows: DeliveryCard[], only?: string) => (
    <ul className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", only)}>
      {rows.map((o) => (
        <li key={o.id}><button type="button" onClick={() => open(o.id)} className="flex h-full w-full cursor-pointer flex-col gap-2 rounded-2xl border border-zinc-200 bg-white p-3.5 text-left text-xs hover:border-amber-300">
          <span className="flex w-full flex-wrap items-start justify-between gap-2"><span className="min-w-0"><b className="block break-words text-sm text-zinc-900">{o.customerName}</b><span className="font-mono text-[11px] text-zinc-500">{o.orderNumber}</span></span><Pill name={o.stage}>{o.stageLabel}</Pill></span>
          <span className="line-clamp-2 break-words text-zinc-600">{o.address}</span><span className="line-clamp-2 break-words text-zinc-500">{o.items}</span>
          <span className="mt-auto flex w-full flex-wrap items-end justify-between gap-2 border-t border-zinc-100 pt-2"><span className="min-w-0 text-zinc-600">{o.rider ? o.rider.name : "No rider"}<span className="block text-[11px] text-zinc-500">{dueText(o)}{o.km !== null && ` · ${o.kmEstimated ? "about " : ""}${o.km} km`}</span></span><span className="text-right"><b className="text-zinc-900">{money(o.total)}</b><span className={cn("block text-[10px] font-semibold", o.paid ? "text-emerald-700" : "text-amber-700")}>{o.paid ? "Paid" : o.payment === "CASH" ? "Cash at door" : "Not paid"}</span></span></span>
        </button></li>
      ))}
    </ul>
  );
  return (
    <section className={cn(CARD, "space-y-3")}>
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1"><Search className="pointer-events-none absolute top-3 left-3 h-3.5 w-3.5 text-zinc-400" /><input type="search" value={search} onChange={(e) => { setSearch(e.target.value); if (page > 1) go({ page: null }); }} aria-label="Search deliveries" placeholder="Order, customer, phone, address or rider" className={cn(FIELD, "pl-8")} /></label>
        <select aria-label="Status" value={group} onChange={set("group")} className={cn(FIELD, "w-auto")}>{groups.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>
        <PeriodPicker all state={period} setState={(s) => go({ period: s.period === "all" ? null : s.period, from: s.period === "custom" ? s.from || null : null, to: s.period === "custom" ? s.to || null : null, page: null })} />
        <select aria-label="Sort" value={params.get("sort") ?? "newest"} onChange={set("sort")} className={cn(FIELD, "w-auto")}>{SORTS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>
        <button type="button" onClick={() => setTable(!table)} className={cn(LINK, "h-10 cursor-pointer")} aria-label={table ? "Show as cards" : "Show as table"}>{table ? <LayoutGrid className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}{table ? "Cards" : "Table"}</button>
        <a href={`/api/delivery/orders?${query}&format=csv`} download className={cn(LINK, "h-10")}><Download className="h-3.5 w-3.5" />CSV</a>
        {mayCreate && <Link href="/dashboard/pos?type=DELIVERY" className={cn(LINK, "h-10 border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800")}><Plus className="h-3.5 w-3.5" />New delivery order</Link>}
      </div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Rider" value={params.get("rider") ?? ""} onChange={set("rider")} className={cn(FIELD, "w-auto")}><option value="">Any rider</option>{riders?.riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        {!!list?.zones.length && <select aria-label="Zone" value={params.get("zone") ?? ""} onChange={set("zone")} className={cn(FIELD, "w-auto")}><option value="">Any zone</option>{list.zones.map((z) => <option key={z}>{z}</option>)}</select>}
        <select aria-label="Payment" value={params.get("payment") ?? ""} onChange={set("payment")} className={cn(FIELD, "w-auto")}><option value="">Any payment</option><option value="CASH">Cash on delivery</option><option value="PREPAID">Card and other</option></select>
      </div>
      {error && <Problem text={error} retry={refresh} />}
      {!list ? !error && <Loading /> : !list.rows.length ? <Blank>No deliveries match.</Blank> : (
        <div className={cn("transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          {cards(list.rows, table ? "md:hidden" : undefined)}
          {table && <div className="hidden overflow-x-auto md:block"><table className="w-full text-left text-xs">
            <thead><tr className="border-b border-zinc-100 text-[11px] text-zinc-500">{["Order", "Status", "Customer", "Zone", "Rider", "Time", "Food", "Fee", "Total"].map((h) => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-zinc-100">{list.rows.map((o) => (
              <tr key={o.id} onClick={() => open(o.id)} className="cursor-pointer hover:bg-zinc-50">
                <td className="py-2.5 pr-3"><button type="button" className="cursor-pointer font-mono font-semibold text-zinc-900 underline-offset-2 hover:underline">{o.orderNumber}</button></td><td className="py-2.5 pr-3"><Pill name={o.stage}>{o.stageLabel}</Pill>{o.failure && <span className="block text-[10px] text-zinc-500">{o.failure}</span>}</td>
                <td className="max-w-52 py-2.5 pr-3 break-words"><b className="text-zinc-900">{o.customerName}</b><span className="block text-zinc-500">{o.address}</span></td><td className="py-2.5 pr-3">{o.zone ?? "–"}</td><td className="py-2.5 pr-3">{o.rider?.name ?? "–"}</td><td className="py-2.5 pr-3 text-zinc-600">{dueText(o)}</td>
                <td className="py-2.5 pr-3 tabular-nums">{money(o.food)}</td><td className="py-2.5 pr-3 tabular-nums">{money(o.fee)}</td><td className="py-2.5 font-bold tabular-nums">{money(o.total)}<span className={cn("block text-[10px] font-semibold", o.paid ? "text-emerald-700" : "text-amber-700")}>{o.paid ? "Paid" : "Not paid"}</span></td>
              </tr>))}</tbody>
          </table></div>}
          <Pager page={list.page} size={20} total={list.total} onPage={(next) => go({ page: next === 1 ? null : String(next) })} />
        </div>
      )}
    </section>
  );
}
