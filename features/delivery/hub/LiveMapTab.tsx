"use client";

import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { CARD, FIELD, Loading, Problem, when } from "@/features/complaints/parts";
import { call, useFetched } from "@/features/complaints/request";
import { Check, LINK, useAction } from "@/features/loyalty/shared";
import { RIDER_STATUS, TRAVELLING, type RiderStatusKey } from "@/lib/delivery/stages";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import type { LiveMapData } from "@/services/delivery/board.service";
import { DeliveryMap, type Line, type Pin } from "../map/DeliveryMap";
import { phoneHref, Pill, useKept } from "./parts";

type Go = (change: Record<string, string | null>) => void;
type Rider = LiveMapData["riders"][number];
type Show = "all" | "waiting" | "out" | "none";

function Route({ rider, data, busy, onOrder, onOpen }: { rider: Rider; data: LiveMapData; busy: boolean; onOrder: (stops: string[]) => void; onOpen: (id: string) => void }) {
  const stops = rider.stops.flatMap((id) => data.deliveries.find((d) => d.id === id) ?? []);
  const move = (from: number, to: number) => { const next = [...rider.stops]; [next[from], next[to]] = [next[to], next[from]]; onOrder(next); };
  if (!stops.length) return <p className="text-zinc-500">No orders now.</p>;
  return (
    <div className="space-y-1.5">
      <ol className="space-y-1.5">{stops.map((d, i) => (
        <li key={d.id} className="flex items-center gap-2 rounded-lg bg-zinc-50 px-2 py-1.5"><b className="w-4 shrink-0 text-center">{i + 1}</b><button type="button" onClick={() => onOpen(d.id)} className="min-w-0 flex-1 cursor-pointer text-left"><span className="block truncate font-semibold text-zinc-900">{d.customerName}</span><span className="block truncate text-[11px] text-zinc-500">{d.stageLabel}{d.promisedTo && ` · due ${when(d.promisedTo).split(", ").at(-1)}`}</span></button>
          {stops.length > 1 && <span className="flex"><button type="button" disabled={busy || i === 0} onClick={() => move(i, i - 1)} aria-label={`${d.customerName} earlier`} className="h-9 w-8 cursor-pointer disabled:opacity-30"><ArrowUp className="mx-auto h-3.5 w-3.5" /></button><button type="button" disabled={busy || i === stops.length - 1} onClick={() => move(i, i + 1)} aria-label={`${d.customerName} later`} className="h-9 w-8 cursor-pointer disabled:opacity-30"><ArrowDown className="mx-auto h-3.5 w-3.5" /></button></span>}
        </li>))}</ol>
      <p className="text-[11px] text-zinc-500">About {rider.routeKm} km in this order. The first suggestion goes to the nearest stop each time. It is not an optimised road route.</p>
    </div>
  );
}

export function LiveMapTab({ go, focus }: { go: Go; focus: string | null }) {
  const { data, error, refresh } = useFetched<LiveMapData>("/api/delivery/live", TOPICS.deliveryMap);
  const view = useKept(data);
  const { busy, run } = useAction();
  const [show, setShow] = useState<Show>("all");
  const [riderFilter, setRiderFilter] = useState("");
  const [zones, setZones] = useState(true);
  const [chosen, setChosen] = useState<string | null>(null);
  const drawn = useMemo(() => {
    if (!view) return null;
    const riders = view.riders.filter((r) => !riderFilter || r.id === riderFilter);
    const deliveries = view.deliveries.filter((d) => (show === "all" || (show === "out" ? TRAVELLING.includes(d.leg) : show === "waiting" && d.leg === "WAITING")) && (!riderFilter || d.rider?.id === riderFilter));
    const picked = riders.find((r) => r.id === (chosen ?? riderFilter));
    const pins: Pin[] = [
      ...(view.pickup ? [{ id: "pickup", at: view.pickup, kind: "restaurant" as const, title: "Restaurant" }] : []),
      ...deliveries.flatMap((d): Pin[] => (d.point ? [{ id: d.id, at: d.point, kind: "home", text: picked?.stops.includes(d.id) ? String(picked.stops.indexOf(d.id) + 1) : undefined, tone: d.late ? "warn" : "brand", title: `${d.customerName}, ${d.stageLabel}`, onClick: () => go({ open: d.id }) }] : [])),
      ...riders.flatMap((r): Pin[] => (r.spot ? [{ id: `rider-${r.id}`, at: r.spot, kind: "rider", faded: !r.spot.fresh, title: `${r.name}${r.spot.demo ? " (demo)" : ""}${r.spot.fresh ? "" : ", last known position"}`, onClick: () => setChosen(r.id) }] : [])),
    ];
    const lines: Line[] = [...deliveries.map((d) => ({ id: `trail-${d.id}`, points: d.trail, color: "#047857" })), ...(picked && picked.route.length > 1 ? [{ id: "route", points: picked.route, dashed: true }] : [])];
    return { pins, lines, areas: zones ? view.zones : [] };
  }, [view, show, riderFilter, zones, chosen, go]);
  if (!view || !drawn) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const focused = view.deliveries.find((d) => d.id === focus)?.point ?? null;
  const missing = view.deliveries.filter((d) => !d.point).length;
  return (
    <div className="space-y-3">
      {error && <Problem text={error} retry={refresh} />}
      {!view.pickup && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">Set where the restaurant is in Settings, Delivery. Distances and routes start there.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Orders on the map" value={show} onChange={(e) => setShow(e.target.value as Show)} className={cn(FIELD, "w-auto")}><option value="all">All open orders</option><option value="waiting">Waiting at the restaurant</option><option value="out">On the road</option><option value="none">No orders</option></select>
        <select aria-label="Rider on the map" value={riderFilter} onChange={(e) => { setRiderFilter(e.target.value); setChosen(null); }} className={cn(FIELD, "w-auto")}><option value="">All riders</option>{view.riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <Check label="Zones" checked={zones} onChange={setZones} />
        <Button size="sm" variant="outline" className="h-10" onClick={() => void refresh()}>Refresh</Button>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-2">
          <DeliveryMap config={view.map} label="Live delivery map" pins={drawn.pins} lines={drawn.lines} areas={drawn.areas} zoomTo={focused} fitKey={`${show}:${riderFilter}`} className="h-[60dvh] min-h-80" />
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-600"><span>🍽 Restaurant</span><span><span aria-hidden className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-sky-700" />Customer</span><span><span aria-hidden className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-rose-700" />Late</span><span><span aria-hidden className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-emerald-700" />Rider</span><span className="opacity-60">🛵 Faded: old position</span><span>Solid line: driven. Dashed: next stops.</span></p>
          {missing > 0 && <p className="text-[11px] text-zinc-500">{missing} {missing === 1 ? "order has" : "orders have"} no pin, so they are not on the map.</p>}
        </div>
        <ul className="space-y-2 lg:max-h-[70dvh] lg:overflow-y-auto">
          {view.riders.filter((r) => !riderFilter || r.id === riderFilter).map((r) => (
            <li key={r.id} className={cn(CARD, "space-y-2 p-3 text-xs sm:p-3", chosen === r.id && "border-amber-400")}>
              <button type="button" onClick={() => setChosen(chosen === r.id ? null : r.id)} aria-expanded={chosen === r.id} className="flex w-full cursor-pointer items-start justify-between gap-2 text-left"><span className="min-w-0"><b className="block break-words text-zinc-900">{r.name}</b><span className="text-[11px] text-zinc-500">{r.spot ? <>{r.spot.fresh ? "Live" : "Last seen"} <TimeAgo date={r.spot.at} />{r.spot.demo && " · demo"}{r.spot.accuracy !== null && r.spot.accuracy > 100 && ` · within ${Math.round(r.spot.accuracy)} m`}</> : "No position shared"}</span></span><Pill name={r.status}>{RIDER_STATUS[r.status as RiderStatusKey] ?? r.status}</Pill></button>
              {(chosen === r.id || r.stops.length > 0) && <Route rider={r} data={view} busy={busy} onOpen={(id) => go({ open: id })} onOrder={(stops) => void run(async () => { await call("/api/delivery/live", "PUT", { riderId: r.id, stops }); await refresh(); }, "Stops reordered")} />}
              {chosen === r.id && <a href={phoneHref(r.phone)} className={LINK}><Phone className="h-3.5 w-3.5" />Call</a>}
            </li>
          ))}
          {!view.riders.length && <li className="text-xs text-zinc-500">No riders yet.</li>}
        </ul>
      </div>
    </div>
  );
}
