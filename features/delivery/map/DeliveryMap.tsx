"use client";

import "leaflet/dist/leaflet.css";
import "./map.css";
import React, { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { LocateFixed, Maximize2, Minimize2 } from "lucide-react";
import type { Pair, Point } from "@/lib/delivery/geo";
import { cn } from "@/lib/utils";
import type { MapConfig } from "@/services/delivery/maps.service";

export interface Pin {
  id: string;
  at: Point;
  kind: "restaurant" | "home" | "rider" | "corner";
  /** Short text inside the pin. */
  text?: string;
  title: string;
  faded?: boolean;
  tone?: "brand" | "warn" | "calm";
  onClick?: () => void;
  onMove?: (to: Point) => void;
}
export interface Line { id: string; points: Pair[]; color?: string; dashed?: boolean }
export interface Area { id: string; name: string; color: string; center?: Point | null; radiusKm?: number | null; polygon?: Pair[]; faded?: boolean }

const SYMBOL: Record<Pin["kind"], string> = { restaurant: "🍽", home: "⌂", rider: "🛵", corner: "" };

function draw(pin: Pin) {
  const node = document.createElement("span");
  node.className = `delivery-pin delivery-pin-${pin.kind} tone-${pin.tone ?? "brand"}${pin.faded ? " is-faded" : ""}`;
  node.textContent = pin.text ?? SYMBOL[pin.kind];
  return node;
}

/** One map for staff, riders and customers. It only draws what it is given. */
export function DeliveryMap({ config, label, pins, lines = [], areas = [], onPick, className, fitKey = "", zoomTo }: {
  config: MapConfig; label: string; pins: Pin[]; lines?: Line[]; areas?: Area[]; onPick?: (at: Point) => void; className?: string;
  /** The view moves to show everything again only when this changes. */
  fitKey?: string;
  zoomTo?: Point | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ L: typeof Leaflet; map: Leaflet.Map } | null>(null);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  const [tilesDown, setTilesDown] = useState(false);
  const markers = useRef(new Map<string, { marker: Leaflet.Marker; look: string }>());
  const shapes = useRef<Leaflet.LayerGroup | null>(null);
  const latest = useRef({ pins, onPick });
  useEffect(() => { latest.current = { pins, onPick }; });
  const { tileUrl, attribution } = config;

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let map: Leaflet.Map | undefined;
    let watch: ResizeObserver | undefined;
    let gone = false;
    const known = markers.current;
    import("leaflet").then((module) => {
      if (gone) return;
      const L = (module as { default?: typeof Leaflet }).default ?? module;
      map = L.map(element, { center: [30, 70], zoom: 5, attributionControl: true });
      map.attributionControl.setPrefix(false);
      let errors = 0;
      L.tileLayer(tileUrl, { attribution, maxZoom: 19 }).on("tileerror", () => { errors += 1; if (errors === 4) setTilesDown(true); }).on("tileload", () => { errors = 0; setTilesDown(false); }).addTo(map);
      map.on("click", (event) => latest.current.onPick?.({ lat: event.latlng.lat, lng: event.latlng.lng }));
      shapes.current = L.layerGroup().addTo(map);
      // A map opened inside a hidden tab or resized box has to measure itself again.
      watch = new ResizeObserver(() => map?.invalidateSize());
      watch.observe(element);
      setReady({ L, map });
    }).catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      watch?.disconnect();
      known.clear();
      shapes.current = null;
      map?.remove();
      setReady(null);
    };
  }, [tileUrl, attribution]);

  useEffect(() => {
    if (!ready) return;
    const { L, map } = ready;
    const seen = new Set(pins.map((p) => p.id));
    for (const [id, { marker }] of markers.current) if (!seen.has(id)) { marker.remove(); markers.current.delete(id); }
    for (const pin of pins) {
      const look = [pin.kind, pin.text, pin.tone, pin.faded, pin.title, !!pin.onMove].join("|");
      let entry = markers.current.get(pin.id);
      if (entry && entry.look !== look) { entry.marker.remove(); entry = undefined; }
      if (!entry) {
        const size = pin.kind === "corner" ? 16 : 34;
        const marker = L.marker([pin.at.lat, pin.at.lng], { icon: L.divIcon({ html: draw(pin), className: `delivery-marker${pin.kind === "rider" ? " glides" : ""}`, iconSize: [size, size] }), title: pin.title, alt: pin.title, keyboard: true, draggable: !!pin.onMove, zIndexOffset: pin.kind === "rider" ? 500 : 0 }).addTo(map);
        const current = () => latest.current.pins.find((p) => p.id === pin.id);
        marker.on("click", () => current()?.onClick?.());
        marker.on("dragend", () => { const { lat, lng } = marker.getLatLng(); current()?.onMove?.({ lat, lng }); });
        entry = { marker, look };
        markers.current.set(pin.id, entry);
      }
      entry.marker.setLatLng([pin.at.lat, pin.at.lng]);
    }
  }, [ready, pins]);

  useEffect(() => {
    const group = shapes.current;
    if (!ready || !group) return;
    const { L } = ready;
    group.clearLayers();
    for (const area of areas) {
      const style = { color: area.color, weight: 2, fillOpacity: area.faded ? 0.04 : 0.12, dashArray: area.faded ? "4 6" : undefined, interactive: false };
      if (area.polygon && area.polygon.length > 1) L.polygon(area.polygon, style).addTo(group);
      else if (area.center && area.radiusKm) L.circle([area.center.lat, area.center.lng], { ...style, radius: area.radiusKm * 1000 }).addTo(group);
    }
    for (const line of lines) if (line.points.length > 1) L.polyline(line.points, { color: line.color ?? "#d97706", weight: 4, opacity: 0.8, dashArray: line.dashed ? "6 8" : undefined, interactive: false }).addTo(group);
  }, [ready, areas, lines]);

  const fit = () => {
    if (!ready) return;
    const { L, map } = ready;
    const bounds = L.latLngBounds([]);
    for (const pin of pins) bounds.extend([pin.at.lat, pin.at.lng]);
    for (const area of areas) {
      if (area.polygon?.length) for (const corner of area.polygon) bounds.extend(corner);
      else if (area.center && area.radiusKm) bounds.extend(L.latLng(area.center.lat, area.center.lng).toBounds(area.radiusKm * 2000));
    }
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
  };
  const count = pins.length + areas.length > 0;
  useEffect(() => { fit(); }, [ready, fitKey, count]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && zoomTo) ready.map.setView([zoomTo.lat, zoomTo.lng], Math.max(ready.map.getZoom(), 15)); }, [ready, zoomTo]);
  useEffect(() => {
    if (!full) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setFull(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [full]);

  const control = "flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 shadow-sm hover:bg-zinc-50";
  return (
    <div className={cn("isolate overflow-hidden bg-zinc-100", full ? "fixed inset-0 z-40" : "relative rounded-2xl border border-zinc-200", !full && (className ?? "h-80"))}>
      <div ref={box} role="application" aria-label={label} className="h-full w-full" />
      <div className="absolute top-2 right-2 z-[1000] flex flex-col gap-1.5">
        <button type="button" onClick={() => setFull(!full)} className={control} aria-label={full ? "Leave full screen" : "Full screen"}>{full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
        <button type="button" onClick={fit} className={control} aria-label="Show everything"><LocateFixed className="h-4 w-4" /></button>
      </div>
      {(failed || tilesDown) && <p role="status" className="absolute inset-x-2 bottom-7 z-[1000] rounded-xl bg-white/95 px-3 py-2 text-center text-xs font-semibold text-zinc-700 shadow">{failed ? "The map could not be loaded. Reload the page to try again." : "Map pictures are not loading. Positions are still correct."}</p>}
    </div>
  );
}
