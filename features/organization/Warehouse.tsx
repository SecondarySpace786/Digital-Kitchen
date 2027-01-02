"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Panel, Pill } from "@/features/analytics/shared";
import { PageShell, RecordTable, Stat } from "@/features/inventory/parts";
import { TRANSFER_STATUSES } from "@/lib/organization/transfers";
import { formatCurrency } from "@/lib/utils";
import type { stockResource } from "@/services/organization/stock.service";
import { day, OFFICE, StatusPill, useOffice, type Read, type ScreenProps } from "./shared";

type Data = Read<typeof stockResource>;
type Row = Data["rows"][number];
const STATE = { OUT: { text: "Out of stock", tone: "bad" }, LOW: { text: "Low", tone: "wait" }, OVER: { text: "Too much", tone: "info" }, FINE: { text: "Fine", tone: "good" } } as const;
const LINK = "inline-flex h-8 items-center rounded-lg border border-zinc-200 px-3 text-xs font-semibold hover:bg-zinc-50";
const worst = (row: Row) => (["OUT", "LOW", "OVER", "FINE"] as const).find((s) => row.places.some((p) => p.state === s)) ?? "FINE";

export function WarehouseScreen({ currency, permissions }: ScreenProps) {
  const { data, error, stale, refresh } = useOffice<Data>("stock");
  const [openId, setOpenId] = useState<string | null>(null);
  const open = data?.rows.find((r) => r.id === openId);
  const money = (value: number) => formatCurrency(value, currency);
  return (
    <PageShell title="Central Warehouse" description="Stock of every branch and warehouse in one list" onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data && permissions.includes("transfers.request") && data.branches.length > 1 && <Link className={LINK} href={`${OFFICE}/transfers`}>Stock transfers</Link>}>
      {data && <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"><Stat title="Stock value" value={money(data.totals.value)} /><Stat title="On the way" value={money(data.totals.moving)} /><Stat title="Low" value={data.totals.low} /><Stat title="Out of stock" value={data.totals.out} /><Stat title="Expiring soon" value={money(data.totals.near)} /><Stat title="Not used lately" value={money(data.totals.dead)} /></div>
        {!data.branches.some((b) => b.kind === "WAREHOUSE") && <p className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600">There is no warehouse yet. Add one in <Link className="font-semibold text-amber-800 hover:underline" href={`${OFFICE}/branches`}>Branches</Link>, and it can buy for everybody and send goods to the branches.</p>}
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{data.branches.map((b) => <li key={b.id} className="rounded-2xl border border-zinc-200 bg-white p-3 text-xs shadow-xs"><p className="truncate font-bold text-zinc-900">{b.name}</p><p className="text-zinc-500">{b.kind === "WAREHOUSE" ? "Warehouse" : "Branch"}, {b.items} items</p><p className="mt-1 font-semibold tabular-nums">{money(b.value)}</p></li>)}</ul>
        {data.suggestions.length > 0 && <Panel title="Suggested transfers" note="Worked out from minimum levels and what other branches can spare. Nothing happens until somebody asks for it."><ul className="divide-y divide-zinc-100">{data.suggestions.slice(0, 8).map((s) => <li key={`${s.fromIngredientId}${s.toId}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span><b>{s.text}</b><span className="block text-zinc-500">{s.why}</span></span>{permissions.includes("transfers.request") && <Link className={LINK} href={`${OFFICE}/transfers?${new URLSearchParams({ from: s.fromId, to: s.toId, item: s.fromIngredientId, quantity: String(s.quantity) })}`}>Prepare</Link>}</li>)}</ul></Panel>}
        <RecordTable name="Stock of all branches" rows={data.rows} empty="No stock yet." filters={[{ label: "State", value: (r) => STATE[worst(r)].text }, { label: "Expiry", value: (r) => (r.nearExpiry > 0 ? "Expiring soon" : "") }, { label: "Use", value: (r) => (r.places.some((p) => p.dead) ? "Not used lately" : "") }]}
          columns={[
            { header: "Item", value: (r) => r.name, render: (r) => <><b className="text-zinc-900">{r.name}</b><span className="block text-[11px] text-zinc-500">{[r.sku, r.unit].filter(Boolean).join(" · ")}</span></> },
            { header: "Warehouse", value: (r) => r.warehouse }, { header: "Branches", value: (r) => r.branchStock }, { header: "On the way", value: (r) => r.transit }, { header: "Reserved", value: (r) => r.reserved },
            { header: "Free", value: (r) => Math.round((r.onHand - r.reserved) * 1000) / 1000 }, { header: "Expiring soon", value: (r) => r.nearExpiry }, { header: "Value", value: (r) => r.value, render: (r) => money(r.value) },
            { header: "State", value: (r) => STATE[worst(r)].text, render: (r) => <Pill tone={STATE[worst(r)].tone}>{STATE[worst(r)].text}</Pill> },
          ]} actions={(r) => <Button size="sm" variant="outline" onClick={() => setOpenId(r.id)}>By branch</Button>} />
        {data.moving.length > 0 && <Panel title="On the way now"><ul className="divide-y divide-zinc-100">{data.moving.map((m, i) => <li key={`${m.transferId}${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span><b>{m.name}, {m.quantity} {m.unit}</b><span className="block text-zinc-500">{m.from} to {m.to}, since {day(m.since)}</span></span><span className="flex items-center gap-2"><StatusPill list={TRANSFER_STATUSES} value={m.status} /><Link className={LINK} href={`${OFFICE}/transfers?open=${m.transferId}`}>{m.number}</Link></span></li>)}</ul></Panel>}
      </>}
      {open && <Modal open onClose={() => setOpenId(null)} size="xl" title={open.name} description={`In ${open.unit}`}><div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-left text-xs"><thead className="text-zinc-500"><tr>{["Place", "In stock", "Reserved", "Expiring soon", "Expired", "Unit cost", "Value", "Last used", "State"].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-zinc-100">{open.places.map((p) => <tr key={p.branchId}><th scope="row" className="py-2 pr-3 font-semibold text-zinc-900">{p.branch}</th><td className="pr-3">{p.onHand}</td><td className="pr-3">{p.reserved}</td><td className="pr-3">{p.nearExpiry}</td><td className={`pr-3 ${p.expired > 0 ? "font-bold text-rose-700" : ""}`}>{p.expired}</td><td className="pr-3">{money(p.unitCost)}</td><td className="pr-3">{money(p.value)}</td><td className="pr-3">{day(p.lastUsed)}{p.dead && <span className="block text-amber-800">Not used lately</span>}</td><td><Pill tone={STATE[p.state].tone}>{STATE[p.state].text}</Pill></td></tr>)}</tbody></table></div></Modal>}
    </PageShell>
  );
}
