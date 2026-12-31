"use client";

import React, { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Blank, CARD, Field, FIELD, Loading, Problem, Tag } from "@/features/complaints/parts";
import { call, useFetched } from "@/features/complaints/request";
import { NumberField } from "@/features/loyalty/BenefitFields";
import { Check, Chips, useAction } from "@/features/loyalty/shared";
import type { Point } from "@/lib/delivery/geo";
import type { Quote } from "@/lib/delivery/pricing";
import { describeHours } from "@/lib/delivery/settings";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { listZones } from "@/services/delivery/config.service";
import type { MapConfig } from "@/services/delivery/maps.service";
import { DeliveryMap, type Pin } from "../map/DeliveryMap";
import { HoursField, METHODS } from "./HoursField";

type Zones = Awaited<ReturnType<typeof listZones>> & { map: MapConfig };
type Saved = Zones["zones"][number];
type Draft = Omit<Saved, "id" | "localities"> & { id?: string; localities: string };

const COLORS = ["#d97706", "#0369a1", "#047857", "#7c3aed", "#be123c", "#52525b"];
const KIND = { RADIUS: "Circle", POLYGON: "Drawn area", AREA: "Area names" } as const;
const blank = (pickup: Point | null): Draft => ({ name: "", kind: "RADIUS", color: COLORS[0], isActive: true, priority: 0, center: pickup, radiusKm: 3, polygon: [], localities: "", minOrder: 0, baseFee: 100, includedKm: 2, perKm: 30, minFee: null, maxFee: null, maxKm: null, freeAbove: null, paymentMethods: [], hours: null, minMinutes: null, maxMinutes: null });

function Editor({ zone, data, onClose, onSaved }: { zone: Draft; data: Zones; onClose: () => void; onSaved: () => void }) {
  const [z, setZ] = useState(zone);
  const { busy, run } = useAction();
  const set = (change: Partial<Draft>) => setZ((now) => ({ ...now, ...change }));
  const pins: Pin[] = [
    ...(data.pickup ? [{ id: "pickup", at: data.pickup, kind: "restaurant" as const, title: "Restaurant" }] : []),
    ...(z.kind === "RADIUS" && z.center ? [{ id: "center", at: z.center, kind: "corner" as const, title: "Middle of the circle. Drag to move.", onMove: (center: Point) => set({ center }) }] : []),
    ...(z.kind === "POLYGON" ? z.polygon.map((c, i): Pin => ({ id: `c${i}`, at: { lat: c[0], lng: c[1] }, kind: "corner", title: `Corner ${i + 1}. Drag to move, click to remove.`, onMove: (to) => setZ((now) => ({ ...now, polygon: now.polygon.map((old, n) => (n === i ? [to.lat, to.lng] : old)) })), onClick: () => setZ((now) => ({ ...now, polygon: now.polygon.filter((_, n) => n !== i) })) })) : []),
  ];
  const number = (key: keyof Draft, label: string, hint?: string, optional = false) => <NumberField label={label} hint={hint} step="any" value={z[key] as number | null} onChange={(n) => set({ [key]: optional ? n : n ?? 0 })} />;
  const save = async () => {
    const ok = await run(() => call("/api/delivery/zones", "POST", { ...z, localities: z.localities.split(/[\n,]/).map((s) => s.trim()).filter(Boolean) }), "Zone saved");
    if (ok) onSaved();
  };
  return (
    <Modal open size="xl" onClose={onClose} title={z.id ? `Edit ${zone.name}` : "New zone"} description="Where you deliver and what it costs." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button isLoading={busy} onClick={() => void save()}>Save zone</Button></>}>
      <div className="grid gap-4 text-xs lg:grid-cols-2">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Name" required>{(p) => <input {...p} value={z.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} className={FIELD} />}</Field><Field label="Shape">{(p) => <select {...p} value={z.kind} onChange={(e) => set({ kind: e.target.value as Draft["kind"] })} className={FIELD}>{Object.entries(KIND).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field></div>
          {z.kind === "RADIUS" && number("radiusKm", "Radius (km)", "In a straight line from the middle. Drag the white dot to move it.")}
          {z.kind === "POLYGON" && <div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 text-zinc-600">Click on the map to add corners. Click a corner to remove it.</p><Button size="sm" variant="outline" disabled={!z.polygon.length} onClick={() => set({ polygon: z.polygon.slice(0, -1) })}>Undo</Button><Button size="sm" variant="outline" disabled={!z.polygon.length} onClick={() => set({ polygon: [] })}>Clear</Button></div>}
          {z.kind === "AREA" && <Field label="Area names" hint="One per line. An address belongs to the zone when its area has this name.">{(p) => <textarea {...p} rows={4} value={z.localities} onChange={(e) => set({ localities: e.target.value })} className={FIELD} />}</Field>}
          {z.kind !== "AREA" && <DeliveryMap config={data.map} label="Zone map" className="h-72" pins={pins} areas={[{ id: "now", name: z.name, color: z.color, center: z.kind === "RADIUS" ? z.center : null, radiusKm: z.radiusKm, polygon: z.kind === "POLYGON" ? z.polygon : undefined }, ...data.zones.filter((o) => o.id !== z.id && o.kind !== "AREA").map((o) => ({ ...o, center: o.center ?? data.pickup, faded: true }))]} fitKey={z.kind}
            onPick={(at) => (z.kind === "POLYGON" ? setZ((now) => ({ ...now, polygon: [...now.polygon, [at.lat, at.lng]] })) : set({ center: at }))} />}
          <div className="flex gap-1.5" role="group" aria-label="Colour">{COLORS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={z.color === c} onClick={() => set({ color: c })} className={cn("h-9 w-9 cursor-pointer rounded-full border-4", z.color === c ? "border-zinc-900" : "border-transparent")} style={{ background: c }} />)}</div>
        </div>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">{number("baseFee", "Fee")}{number("includedKm", "Kilometres included")}{number("perKm", "Each further km")}{number("minOrder", "Smallest order")}{number("minFee", "Lowest fee", "Optional", true)}{number("maxFee", "Highest fee", "Optional", true)}{number("freeAbove", "Free from", "Optional", true)}{number("maxKm", "Longest distance (km)", "Optional", true)}{number("minMinutes", "Fastest (minutes)", "Optional", true)}{number("maxMinutes", "Slowest (minutes)", "Optional", true)}{number("priority", "Priority", "Where zones overlap, the higher one counts.")}</div>
          <Chips label="Payment" options={METHODS} value={z.paymentMethods} onChange={(paymentMethods) => set({ paymentMethods })} hint="None chosen: every method you accept." />
          <HoursField label="Own hours" hint="Off: the general delivery hours." value={z.hours} onChange={(hours) => set({ hours })} />
          <Check label="Zone is on" checked={z.isActive} onChange={(isActive) => set({ isActive })} />
        </div>
      </div>
    </Modal>
  );
}

function Tester({ data }: { data: Zones }) {
  const [at, setAt] = useState<Point | null>(null);
  const [area, setArea] = useState("");
  const [subtotal, setSubtotal] = useState<number | null>(1000);
  const [result, setResult] = useState<(Quote & { charged: number }) | null>(null);
  const { busy, run } = useAction();
  const pins = useMemo<Pin[]>(() => [...(data.pickup ? [{ id: "pickup", at: data.pickup, kind: "restaurant" as const, title: "Restaurant" }] : []), ...(at ? [{ id: "test", at, kind: "home" as const, title: "Test address", onMove: setAt }] : [])], [data.pickup, at]);
  const areas = useMemo(() => data.zones.filter((z) => z.kind !== "AREA").map((z) => ({ ...z, center: z.center ?? data.pickup, faded: !z.isActive })), [data]);
  const money = (v: number) => formatCurrency(v, data.currency);
  return (
    <section className={cn(CARD, "space-y-3 text-xs")}>
      <h3 className="text-sm font-bold text-zinc-900">Map and price check</h3><p className="text-zinc-500">Click on the map or type an area to see what a customer there would pay.</p>
      <DeliveryMap config={data.map} label="Delivery zones" className="h-80" pins={pins} areas={areas} onPick={setAt} />
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => setResult(await call("/api/delivery/zones", "POST", { test: true, point: at, area, subtotal: subtotal ?? 0 }))); }}>
        <Field label="Area" className="w-40">{(p) => <input {...p} value={area} onChange={(e) => setArea(e.target.value)} className={FIELD} />}</Field><NumberField label="Food total" className="w-32" step="any" value={subtotal} onChange={setSubtotal} /><Button type="submit" isLoading={busy}>Check</Button>
      </form>
      {result && <div role="status" className={cn("rounded-xl border p-3", result.problems.length ? "border-rose-200 bg-rose-50 text-rose-900" : "border-emerald-200 bg-emerald-50 text-emerald-900")}><b>{result.problems.length ? "Not possible" : `Fee: ${money(result.charged)}`}</b>{result.problems.map((p) => <p key={p.code}>{p.message}</p>)}<p>{[result.zone?.name ?? "No zone", result.distanceKm !== null && `${result.distanceKm} km${result.distanceSource === "ESTIMATED" ? " (estimated)" : ""}`, result.originalFee !== result.charged && `usually ${money(result.originalFee)}`].filter(Boolean).join(" · ")}</p></div>}
    </section>
  );
}

export function ZonesTab({ mayEdit }: { mayEdit: boolean }) {
  const { data, error, refresh } = useFetched<Zones>("/api/delivery/zones", TOPICS.deliverySetup);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<Saved | null>(null);
  const { busy, run } = useAction();
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const money = (v: number) => formatCurrency(v, data.currency);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-zinc-600">{data.zones.some((z) => z.isActive) ? "Your zones decide where you deliver and the fee." : "No zone is on, so the general fee in Settings applies everywhere."}</p>{mayEdit && <Button size="sm" className="h-10" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing(blank(data.pickup))}>Add zone</Button>}</div>
      {!data.zones.length ? <Blank>No zones yet.</Blank> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{data.zones.map((z) => (
          <li key={z.id} className={cn(CARD, "space-y-2 text-xs", !z.isActive && "opacity-70")}>
            <div className="flex items-start justify-between gap-2"><b className="flex min-w-0 items-center gap-2 text-sm text-zinc-900"><span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: z.color }} /><span className="break-words">{z.name}</span></b><Tag>{z.isActive ? KIND[z.kind] : "Off"}</Tag></div>
            <p className="text-zinc-700">{money(z.baseFee)}{z.perKm > 0 && `, then ${money(z.perKm)} per km after ${z.includedKm} km`}</p>
            <p className="text-zinc-500">{[z.kind === "RADIUS" && `${z.radiusKm} km around`, z.kind === "AREA" && z.localities.slice(0, 4).join(", "), z.minOrder > 0 && `from ${money(z.minOrder)}`, z.freeAbove && `free from ${money(z.freeAbove)}`, z.maxKm && `up to ${z.maxKm} km`, z.hours && describeHours(z.hours)].filter(Boolean).join(" · ")}</p>
            {mayEdit && <div className="flex gap-2"><Button size="sm" variant="outline" className="h-9" onClick={() => setEditing({ ...z, localities: z.localities.join("\n") })}>Edit</Button><Button size="sm" variant="ghost" className="h-9" onClick={() => setRemoving(z)}>Remove</Button></div>}
          </li>))}</ul>
      )}
      <Tester data={data} />
      {editing && <Editor zone={editing} data={data} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} />}
      {removing && <Modal open size="sm" onClose={() => setRemoving(null)} title={`Remove ${removing.name}?`} description="Earlier deliveries keep the zone name and their price." footer={<><Button variant="outline" onClick={() => setRemoving(null)}>Keep</Button><Button variant="danger" isLoading={busy} onClick={() => void run(async () => { await call(`/api/delivery/zones?id=${removing.id}`, "DELETE"); await refresh(); setRemoving(null); }, "Zone removed")}>Remove</Button></>}><p className="text-xs text-zinc-600">You can also switch a zone off instead.</p></Modal>}
    </div>
  );
}
