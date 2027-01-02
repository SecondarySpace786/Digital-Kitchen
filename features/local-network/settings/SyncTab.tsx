"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { explainProblem } from "@/features/sync/problems";
import type { Network } from "./data";
import { Card, Empty, Facts, Field, SELECT, when } from "./parts";

const KINDS: Record<string, string> = { sale: "Sale or payment", order: "Order change", table: "Table change", request: "Guest request", "request.move": "Guest request" };
const STATUS: Record<string, ["success" | "warning" | "neutral", string]> = { DONE: ["success", "Recorded"], SYNCED: ["success", "Recorded"], AHEAD: ["neutral", "Already further online"], REVIEW: ["warning", "Needs a decision"], DISCARDED: ["neutral", "Not recorded"] };
type Row = Network["overview"]["review"][number];

export function SyncTab({ network }: { network: Network }) {
  const { overview, status, live, act, acting } = network;
  const [open, setOpen] = useState<Row | null>(null);
  const { counts } = overview;
  return (
    <div className="space-y-4">
      <Card title="Synchronization" action={<div className="flex gap-2">{live && <Button size="sm" variant="secondary" isLoading={acting === "sync"} onClick={async () => { await act("sync", "sync", {}, "Synchronized"); await network.reload(); }}>Synchronize now</Button>}<Link href="/dashboard/sync" className="inline-flex h-8 items-center rounded-lg border border-zinc-200 bg-white px-3 font-semibold text-zinc-800 hover:bg-zinc-50">Sales of this device</Link></div>}>
        <Facts facts={[["Waiting on the Hub", String(status?.cloud.pending ?? overview.hub?.health?.pending ?? 0)], ["Provisional cash on the Hub", String(status?.cloud.cash ?? overview.hub?.health?.cash ?? 0)], ["Last synchronized", when(status?.cloud.lastSyncAt ?? overview.hub?.lastSeenAt)], ["Recorded through the Hub", String((counts.DONE ?? 0) + (counts.SYNCED ?? 0))], ["Need a decision", String(counts.REVIEW ?? 0), counts.REVIEW ? "bad" : undefined], ["Not recorded", String(counts.DISCARDED ?? 0)]]} />
        <p className="mt-3 text-zinc-500">Provisional cash is not revenue yet. It is counted once the cloud has recorded it.</p>
      </Card>
      <Card title="Need a decision" note="The cloud did not record these by itself, because something changed in the meantime.">
        {!overview.review.length ? <Empty>Nothing waits for you.</Empty> : (
          <ul className="divide-y divide-zinc-100">{overview.review.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 flex-1 basis-60"><p className="font-semibold text-zinc-900">{row.sale?.localReference ?? KINDS[row.kind]} · {row.by} · {when(row.at)}</p><p className="font-semibold text-amber-800">{row.sale ? explainProblem({ code: row.problem ?? "", message: row.message ?? "" }) : row.message}</p></div>
              <Button size="sm" variant="secondary" disabled={!overview.supervisor} onClick={() => setOpen(row)}>Decide</Button>
            </li>
          ))}</ul>
        )}
      </Card>
      <Card title="Latest changes from the Hub" note="Sales are listed in the Sync Center.">
        {!overview.operations.length ? <Empty>Nothing came through the Hub yet.</Empty> : (
          <ul className="divide-y divide-zinc-100">{overview.operations.map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{KINDS[o.kind] ?? o.kind} · {o.by} · {when(o.at)}<span className="text-zinc-500"> · recorded {when(o.syncedAt)}</span></span><Badge variant={STATUS[o.status]?.[0] ?? "neutral"}>{STATUS[o.status]?.[1] ?? o.status}</Badge></li>)}</ul>
        )}
      </Card>
      {open && <Decide row={open} network={network} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Decide({ row, network, onClose }: { row: Row; network: Network; onClose: () => void }) {
  const { sale } = row;
  const [choice, setChoice] = useState(sale?.hasOrder ? "AS_SOLD" : sale ? "CURRENT" : "accept");
  const [extra, setExtra] = useState<"RETURNED" | "TIP">("RETURNED");
  const [reason, setReason] = useState("");
  const needsReason = choice !== "accept";
  const save = async () => {
    const decision = choice === "accept" ? { accept: true } : choice === "discard" ? { discard: reason } : { sale: { prices: choice, extra, reason } };
    if (await network.change({ action: "decide", id: row.id, decision }, "Decided")) { if (network.live) void network.act("nudge", "nudge", {}); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title={sale ? `${sale.localReference} needs a decision` : "Needs a decision"} description={`${row.by} · ${when(row.at)}`}
      footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button variant={choice === "discard" ? "danger" : "secondary"} isLoading={network.busy} disabled={needsReason && reason.trim().length < 3} onClick={() => void save()}>Confirm</Button></>}>
      <div className="grid gap-3 text-xs">
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-900">{sale ? explainProblem({ code: row.problem ?? "", message: row.message ?? "" }) : row.message}</p>
        {sale && <p>Total {sale.total.toLocaleString()}, cash collected {sale.cash.toLocaleString()}.</p>}
        <Field label="What should happen"><select className={SELECT} value={choice} onChange={(e) => setChoice(e.target.value)}>
          {sale?.hasOrder && <option value="AS_SOLD">Record it as it was sold</option>}
          {sale && <option value="CURRENT">{sale.hasOrder ? "Record it at today's prices" : "Record what is still owed"}</option>}
          {!sale && <option value="accept">Leave it as it is online</option>}
          {sale && <option value="discard">Do not record it</option>}
        </select></Field>
        {sale && choice !== "discard" && sale.cash > 0 && <Field label="If more cash was taken than is owed"><select className={SELECT} value={extra} onChange={(e) => setExtra(e.target.value as "RETURNED" | "TIP")}><option value="RETURNED">It was given back</option><option value="TIP">It was a tip</option></select></Field>}
        {needsReason && <Input label="Reason" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </div>
    </Modal>
  );
}
