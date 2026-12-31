"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Phone, Plus, Search, UserRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Blank, CARD, FIELD, Loading, Problem } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { RIDER_STATUS, type RiderStatusKey } from "@/lib/delivery/stages";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency, wrappable } from "@/lib/utils";
import type { RiderList } from "@/services/delivery/riders.service";
import { Pill } from "./parts";
import { RiderEditor } from "./RiderEditor";
import { RiderPanel } from "./RiderPanel";

type Go = (change: Record<string, string | null>) => void;

export const Photo = ({ url, name, className }: { url: string | null; name: string; className?: string }) => (
  <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-zinc-100 text-zinc-500", className)}>{url ? <Image src={url} alt={name} width={88} height={88} unoptimized className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5" />}</span>
);

export function RidersTab({ go, open, mayEdit, maySettle }: { go: Go; open: string | null; mayEdit: boolean; maySettle: boolean }) {
  const { data, error, refresh } = useFetched<RiderList>("/api/delivery/team", TOPICS.riders);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [adding, setAdding] = useState(false);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const words = search.trim().toLowerCase();
  const rows = data.riders.filter((r) => (status === "INACTIVE" ? !r.isActive : r.isActive && (!status || r.status === status)) && (!words || [r.name, r.phone, r.code, r.employeeId, r.plate].some((v) => v?.toLowerCase().includes(words))));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1"><Search className="pointer-events-none absolute top-3 left-3 h-3.5 w-3.5 text-zinc-400" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search riders" placeholder="Name, phone, ID or number plate" className={cn(FIELD, "pl-8")} /></label>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={cn(FIELD, "w-auto")}><option value="">All active riders</option>{Object.entries(RIDER_STATUS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}<option value="INACTIVE">Switched off</option></select>
        {mayEdit && <Button size="sm" className="h-10" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAdding(true)}>Add rider</Button>}
      </div>
      {error && <Problem text={error} retry={refresh} />}
      {data.unlinked.length > 0 && mayEdit && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"><b>{data.unlinked.map((u) => u.name).join(", ")}</b> {data.unlinked.length === 1 ? "has" : "have"} the Rider role but no rider record yet. Add a rider and choose the existing account.</p>}
      {!rows.length ? <Blank>{data.riders.length ? "No riders match." : "No riders yet. Add your first one."}</Blank> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map((r) => (
          <li key={r.id} className={cn(CARD, "space-y-3 text-xs", !r.isActive && "opacity-70")}>
            <button type="button" onClick={() => go({ rider: r.id })} className="flex w-full cursor-pointer items-start gap-3 text-left"><Photo url={r.photo} name={r.name} /><span className="min-w-0 flex-1"><b className="block break-words text-sm text-zinc-900">{r.name}</b><span className="block break-words text-[11px] text-zinc-500">{[r.employeeId, r.vehicle, r.plate].filter(Boolean).join(" · ")}</span></span><Pill name={r.isActive ? r.status : "OFFLINE"}>{r.isActive ? RIDER_STATUS[r.status as RiderStatusKey] ?? r.status : "Switched off"}</Pill></button>
            <dl className="grid grid-cols-3 gap-2 text-center">{([["Orders now", `${r.active} of ${r.limit}`], ["Last 24 h", String(r.deliveredToday)], ["Cash held", formatCurrency(r.cash, data.currency)]] as const).map(([label, value]) => <div key={label} className="min-w-0 rounded-xl bg-zinc-50 px-1 py-2"><dt className="text-[10px] text-zinc-500">{label}</dt><dd className="break-words font-bold text-zinc-900 tabular-nums">{wrappable(value)}</dd></div>)}</dl>
            <p className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500"><span>{r.onShift ? "On shift" : "Not on shift"}{r.sharing && " · sharing location"}{!r.linked && " · no staff account"}</span><a href={`tel:${r.phone}`} className="inline-flex min-h-8 items-center gap-1 font-semibold text-zinc-800"><Phone className="h-3 w-3" />{r.phone}</a></p>
            {r.papers && <p className={cn("rounded-lg px-2 py-1 font-semibold", r.papers === "EXPIRED" ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-900")}>{r.papers === "EXPIRED" ? "Licence or vehicle papers have expired" : "Licence or vehicle papers run out within 30 days"}</p>}
          </li>))}</ul>
      )}
      {adding && <RiderEditor list={data} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); void refresh(); go({ rider: id }); }} />}
      {open && <RiderPanel key={open} id={open} list={data} mayEdit={mayEdit} maySettle={maySettle} go={go} onClose={() => go({ rider: null })} />}
    </div>
  );
}
