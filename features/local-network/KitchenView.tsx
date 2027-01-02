"use client";

import React, { useEffect, useRef, useState } from "react";
import { Maximize2, Printer, Volume2, VolumeX } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Section, TaskCard } from "@/features/roles/workspace";
import { placeOf } from "@/lib/local-hub/board";
import { askHub } from "@/lib/local-hub/browser";
import type { BoardOrder } from "@/lib/local-hub/model";
import { isForStation, labelOf, laneOf, stationProgress, type Lane } from "@/lib/local-hub/rules";
import { useHub, useHubAction, useHubData } from "./hooks";
import { useNews } from "./news";

const LATE_MINUTES = 15;
const LANES: { key: Lane; title: string; empty: string }[] = [{ key: "new", title: "New", empty: "No new tickets." }, { key: "cooking", title: "Preparing", empty: "Nothing on the pass yet." }, { key: "done", title: "Ready", empty: "Nothing waiting for pickup." }];

/** Says that the tickets are on this screen, once somebody could really see them. */
function useReceived(orders: BoardOrder[], isKitchen: boolean, ready: boolean) {
  const told = useRef(new Set<string>());
  useEffect(() => {
    if (!isKitchen || !ready) return;
    const tell = () => {
      if (document.visibilityState !== "visible") return;
      const fresh = orders.filter((o) => !told.current.has(o.id)).map((o) => o.id);
      if (!fresh.length) return;
      fresh.forEach((id) => told.current.add(id));
      askHub("order.received", { orderIds: fresh.slice(0, 200) }).catch(() => fresh.forEach((id) => told.current.delete(id)));
    };
    tell();
    document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  }, [orders, isKitchen, ready]);
}

export function KitchenView() {
  const { link } = useHub();
  const { act, busy } = useHubAction();
  const { value: setup } = useHubData("setup", {});
  const { value: printing } = useHubData("printers", {});
  const { sound, toggleSound } = useNews(["ticket", "cancelled"]);
  const board = useRef<HTMLDivElement>(null);
  const all = setup?.stations ?? [];
  const assigned = link.self?.device.stationIds ?? [];
  const [chosen, setChosen] = useState("");
  const stations = chosen ? [chosen] : assigned.length ? assigned : null;
  const orders = (link.board?.orders ?? []).filter((o) => laneOf(o, stations));
  useReceived(orders, link.self?.device.type === "KITCHEN", link.phase === "READY");
  const nameOf = (id: string) => all.find((s) => s.id === id)?.name ?? "Kitchen";
  const hasTicketPrinter = printing?.printers.some((p) => p.enabled && p.stations.length);

  return (
    <div ref={board} className="space-y-4 overflow-y-auto bg-[#f8f7f4] fullscreen:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">Kitchen Display{assigned.length ? ` · ${assigned.map(nameOf).join(", ")}` : ""}</h2>
        <div className="flex flex-wrap gap-2">
          {!assigned.length && all.length > 1 && (
            <select aria-label="Station" value={chosen} onChange={(e) => setChosen(e.target.value)} className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs font-semibold"><option value="">All stations</option>{all.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          )}
          <Button size="sm" variant="outline" aria-pressed={sound} onClick={toggleSound} leftIcon={sound ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}>{sound ? "Sound on" : "Sound off"}</Button>
          <Button size="sm" variant="outline" onClick={() => void board.current?.requestFullscreen?.()} leftIcon={<Maximize2 className="h-3.5 w-3.5" />}>Full screen</Button>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {LANES.map((lane) => {
          const queue = orders.filter((o) => laneOf(o, stations) === lane.key);
          const next = lane.key === "new" ? "PREPARING" : lane.key === "cooking" ? "READY" : null;
          return (
            <Section key={lane.key} layout="space-y-3" title={lane.title} count={queue.length} empty={lane.empty}>
              {queue.map((order) => {
                const others = [...stationProgress(order)].filter(([id]) => id && stations && !stations.includes(id));
                return (
                  <TaskCard key={order.id} title={`${placeOf(order)} · ${labelOf(order)}`} since={order.createdAt} lateAfter={next ? LATE_MINUTES : undefined} urgency={next ? "waiting" : "ready"}
                    detail={
                      <>
                        <ul className="mt-1 space-y-1">
                          {order.items.filter((i) => isForStation(i, stations)).map((item) => (
                            <li key={item.id} className="text-sm text-zinc-900">
                              <span className="font-extrabold">{item.quantity} ×</span> {item.name}
                              {item.options && <span className="block text-xs text-zinc-600">{item.options}</span>}
                              {item.notes && <span className="block text-xs font-semibold text-amber-800">{item.notes}</span>}
                            </li>
                          ))}
                        </ul>
                        {order.notes && <p className="mt-1 font-semibold text-amber-800">{order.notes}</p>}
                        {others.length > 0 && <p className="mt-2 flex flex-wrap gap-1">{others.map(([id, p]) => <Badge key={id} variant={p.ready === p.total ? "success" : "neutral"}>{nameOf(id)} {p.ready}/{p.total}</Badge>)}</p>}
                        {lane.key === "done" && order.status !== "READY" && <p className="mt-2 font-semibold text-zinc-600">Your part is ready. Other stations are still cooking.</p>}
                      </>
                    }>
                    {next && <Button size="sm" variant="secondary" className="flex-1" isLoading={busy === order.id} disabled={link.phase !== "READY"} onClick={() => void act(order.id, "order.move", { op: crypto.randomUUID(), orderId: order.id, status: next })}>{next === "PREPARING" ? "Start cooking" : "Ready"}</Button>}
                    {hasTicketPrinter && <Button size="sm" variant="outline" aria-label={`Print ${labelOf(order)}`} disabled={link.phase !== "READY"} onClick={() => void act(order.id, "print", { op: crypto.randomUUID(), what: { kind: "ticket", orderId: order.id } }, "Ticket sent to the printer, if it was not printed before")}><Printer className="h-3.5 w-3.5" /></Button>}
                  </TaskCard>
                );
              })}
            </Section>
          );
        })}
      </div>
    </div>
  );
}
