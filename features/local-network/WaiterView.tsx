"use client";

import React, { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Section, StatGrid, TaskCard } from "@/features/roles/workspace";
import { REQUEST_KIND_META, type RequestKind, type RequestStage } from "@/lib/cx/service-requests";
import { placeOf } from "@/lib/local-hub/board";
import type { BoardOrder, BoardTable } from "@/lib/local-hub/model";
import { labelOf } from "@/lib/local-hub/rules";
import { orderStatusLabel, servedAction } from "@/lib/order-place";
import { useHub, useHubAction } from "./hooks";
import { useNews, useSeen } from "./news";

export const TABLE_BADGES = { AVAILABLE: "success", OCCUPIED: "warning", RESERVED: "info", NEEDS_CLEANING: "neutral" } as const;
const NEXT: Partial<Record<RequestStage, ["ACKNOWLEDGED" | "ON_THE_WAY" | "COMPLETED", string]>> = { REQUESTED: ["ACKNOWLEDGED", "I take it"], ACKNOWLEDGED: ["ON_THE_WAY", "On my way"], ON_THE_WAY: ["COMPLETED", "Done"] };
const words = (status: string) => status.toLowerCase().replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const dishes = (order: BoardOrder) => order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");

/** The actions a person at a table needs, in the same words everywhere. */
export function TableActions({ table }: { table: BoardTable }) {
  const { link } = useHub();
  const { act, busy } = useHubAction();
  const [asking, setAsking] = useState(false);
  const off = link.phase !== "READY";
  const set = (status: BoardTable["status"], done: string) => void act(table.id, "table.set", { op: crypto.randomUUID(), tableId: table.id, status, version: table.version }, done);
  const ask = (kind: RequestKind) => { setAsking(false); void act(`ask:${table.id}`, "request.create", { op: crypto.randomUUID(), tableId: table.id, kind }, "Request sent"); };
  return (
    <div className="mt-auto flex flex-wrap gap-1.5">
      {(table.status === "AVAILABLE" || table.status === "RESERVED") && <Button size="sm" variant="secondary" disabled={off} isLoading={busy === table.id} onClick={() => set("OCCUPIED", `Table ${table.number} is taken`)}>Seat guests</Button>}
      {table.status === "OCCUPIED" && <Button size="sm" variant="outline" disabled={off} isLoading={busy === table.id} onClick={() => set("NEEDS_CLEANING", `Cleaning requested for table ${table.number}`)}>Request cleaning</Button>}
      {table.status === "NEEDS_CLEANING" && <Button size="sm" variant="outline" disabled={off} isLoading={busy === table.id} onClick={() => set("AVAILABLE", `Table ${table.number} is free`)}>Cleaned</Button>}
      {table.status === "OCCUPIED" && !asking && <Button size="sm" variant="outline" disabled={off} onClick={() => setAsking(true)}>Call or bill</Button>}
      {asking && (["WAITER", "BILL", "WATER"] as RequestKind[]).filter((k) => REQUEST_KIND_META[k]).map((kind) => <Button key={kind} size="sm" variant="secondary" disabled={off} onClick={() => ask(kind)}>{REQUEST_KIND_META[kind].label}</Button>)}
    </div>
  );
}

export function RequestCards() {
  const { link } = useHub();
  const { act, busy } = useHubAction();
  const tables = new Map(link.board?.tables.map((t) => [t.id, t.number]));
  return (link.board?.requests ?? []).map((request) => {
    const next = NEXT[request.stage];
    return (
      <TaskCard key={request.id} title={`Table ${tables.get(request.tableId) ?? "?"}: ${REQUEST_KIND_META[request.kind].label.toLowerCase()}`} detail={request.message ?? (request.stage === "REQUESTED" ? "Waiting for a waiter" : words(request.stage))} since={request.createdAt} lateAfter={5}>
        {next && <Button size="sm" variant={request.stage === "REQUESTED" ? "secondary" : "primary"} className="flex-1" disabled={link.phase !== "READY"} isLoading={busy === request.id} onClick={() => void act(request.id, "request.move", { op: crypto.randomUUID(), requestId: request.id, stage: next[0] })}>{next[1]}</Button>}
      </TaskCard>
    );
  });
}

export function WaiterView() {
  const { link } = useHub();
  const { act, busy } = useHubAction();
  const { sound, toggleSound } = useNews(["ready", "part", "request", "cancelled"]);
  const { seen, markSeen } = useSeen();
  const { orders = [], tables = [], requests = [] } = link.board ?? {};
  const ready = orders.filter((o) => o.status === "READY");
  const cooking = orders.filter((o) => ["PENDING_APPROVAL", "APPROVED", "PREPARING"].includes(o.status));
  const off = link.phase !== "READY";
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">My Service</h2>
        <Button size="sm" variant="outline" aria-pressed={sound} onClick={toggleSound} leftIcon={sound ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}>{sound ? "Sound on" : "Sound off"}</Button>
      </div>
      <StatGrid stats={[{ label: "My tables", value: tables.length }, { label: "Guests calling", value: requests.length }, { label: "Ready to serve", value: ready.length }, { label: "In progress", value: cooking.length }]} />
      <Section title="Needs you now" count={requests.length + ready.length} empty="No calls and nothing waiting at the pass.">
        {[...ready.map((order) => {
          const action = servedAction(order.orderType);
          return (
            <TaskCard key={order.id} title={`${placeOf(order)}: food ready`} detail={<>{labelOf(order)} · {dishes(order)}</>} since={order.readyAt ?? order.createdAt} lateAfter={5} urgency="ready">
              {!seen.has(order.id) && <Button size="sm" variant="outline" onClick={() => markSeen(order.id)}>I saw it</Button>}
              {action && <Button size="sm" variant="secondary" className="flex-1" disabled={off} isLoading={busy === order.id} onClick={() => void act(order.id, "order.move", { op: crypto.randomUUID(), orderId: order.id, status: "SERVED" }, `${placeOf(order)} served`)}>{action}</Button>}
            </TaskCard>
          );
        }), ...RequestCards()]}
      </Section>
      <Section title="In the kitchen" count={cooking.length} empty="No orders in progress.">
        {cooking.map((order) => {
          const done = order.items.filter((i) => i.status === "READY").length;
          return (
            <TaskCard key={order.id} title={`${placeOf(order)} · ${labelOf(order)}`} since={order.createdAt} lateAfter={20} urgency="calm"
              detail={<>{dishes(order)}<span className="mt-1 block font-semibold">{orderStatusLabel(order.status, order.orderType)}{done > 0 && ` · ${done} of ${order.items.length} ready`}{order.status === "APPROVED" && !Object.keys(order.received).length && " · not on the kitchen screen yet"}</span></>}>
              {order.status === "PENDING_APPROVAL" && <Button size="sm" variant="primary" className="flex-1" disabled={off} isLoading={busy === order.id} onClick={() => void act(order.id, "order.move", { op: crypto.randomUUID(), orderId: order.id, status: "APPROVED" }, "Sent to the kitchen")}>Send to kitchen</Button>}
            </TaskCard>
          );
        })}
      </Section>
      <Section title="My tables" empty="No tables are assigned to you yet." layout="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        {tables.map((table) => (
          <li key={table.id} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-base font-bold text-zinc-900">Table {table.number}</h3><p className="text-xs text-zinc-500">{table.zone}{table.reservation && ` · Reserved ${new Date(table.reservation.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}</p></div><Badge variant={TABLE_BADGES[table.status]}>{words(table.status)}</Badge></div>
            <TableActions table={table} />
          </li>
        ))}
      </Section>
    </div>
  );
}
