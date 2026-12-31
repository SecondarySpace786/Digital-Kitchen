"use client";

import React, { useState } from "react";
import { LocateFixed, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { call, messageOf } from "@/features/complaints/request";
import type { Point } from "@/lib/delivery/geo";
import type { MapConfig } from "@/services/delivery/maps.service";
import { DeliveryMap } from "../map/DeliveryMap";
import { useHere } from "../map/useHere";
import type { GuestLanguage } from "./language";

interface Place { label: string; point: Point; area?: string; city?: string }

export function PinField({ language: { t }, slug, live, value, onChange, onPlace, problem }: {
  language: GuestLanguage; slug: string; live: { map: MapConfig; pickup: Point | null; addressSearch: boolean }; value: Point | null; onChange: (point: Point | null) => void; onPlace: (place: { area?: string; city?: string }) => void; problem?: string;
}) {
  const here = useHere();
  const [vague, setVague] = useState(0);
  const [words, setWords] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const [zoom, setZoom] = useState<Point | null>(null);
  const put = (point: Point, near = 0) => { onChange({ lat: point.lat, lng: point.lng }); setVague(near); };
  const locate = async () => {
    const at = await here.find();
    if (at) { put(at, at.accuracy > 60 ? Math.round(at.accuracy) : 0); setZoom({ lat: at.lat, lng: at.lng }); }
  };
  const search = async () => {
    if (words.trim().length < 3) return;
    setSearching(true);
    setError("");
    try { setFound((await call<{ places: Place[] }>(`/api/public/r/${slug}/delivery/places?${new URLSearchParams({ q: words.trim() })}`)).places); } catch (failure) { setFound(null); setError(messageOf(failure)); }
    setSearching(false);
  };
  return (
    <fieldset className="space-y-2">
      <legend className="font-bold text-zinc-900">{t("dvPin")}</legend>
      <p className="text-[11px] text-zinc-500">{t("dvPinHint")}</p>
      {live.addressSearch && <div className="flex gap-2"><input type="search" value={words} maxLength={160} aria-label={t("dvSearch")} placeholder={t("dvSearch")} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} className="h-10 w-full min-w-0 rounded-xl border border-zinc-200 bg-white px-3 outline-none focus:border-amber-500" /><Button type="button" variant="outline" className="h-10" aria-label={t("dvSearch")} isLoading={searching} onClick={() => void search()}><Search className="h-4 w-4" /></Button></div>}
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      {found && (found.length ? <ul className="space-y-1">{found.map((p) => <li key={`${p.point.lat},${p.point.lng}`}><button type="button" onClick={() => { put(p.point); setZoom(p.point); onPlace(p); setFound(null); }} className="min-h-10 w-full cursor-pointer rounded-xl border border-zinc-200 px-3 py-2 text-start hover:border-amber-400">{p.label}</button></li>)}</ul> : <p className="text-zinc-600">{t("dvSearchNone")}</p>)}
      <DeliveryMap config={live.map} label={t("dvPin")} className="h-56" zoomTo={zoom} fitKey={value ? "pin" : "none"} onPick={(at) => put(at)} pins={[...(live.pickup ? [{ id: "pickup", at: live.pickup, kind: "restaurant" as const, title: "Restaurant" }] : []), ...(value ? [{ id: "home", at: value, kind: "home" as const, title: t("dvYou"), onMove: (at: Point) => put(at) }] : [])]} />
      <div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" variant="outline" className="h-10" isLoading={here.busy} leftIcon={<LocateFixed className="h-3.5 w-3.5" />} onClick={() => void locate()}>{t("dvHere")}</Button>{value && <button type="button" onClick={() => { onChange(null); setVague(0); }} className="min-h-10 cursor-pointer px-2 font-semibold text-zinc-600 underline">{t("dvPinClear")}</button>}</div>
      <p role="status" className="text-amber-800 empty:hidden">{here.code ? t(`dvHere${here.code}`) : vague ? t("dvHereVague", { m: vague }) : ""}</p>
      {problem && <p role="alert" className="font-semibold text-rose-700">{problem}</p>}
    </fieldset>
  );
}
