"use client";

import React, { useState } from "react";
import { MessageCircle, Phone } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { FIELD, Field, Loading, onDay, Problem, Section, when } from "@/features/complaints/parts";
import { call, useFetched } from "@/features/complaints/request";
import { LINK, useAction } from "@/features/loyalty/shared";
import { EmployeeDocumentsField } from "@/features/staff/EmployeeDocumentsField";
import { PAY_MODELS, type PayModel } from "@/lib/delivery/money";
import { RIDER_STATUS, type RiderStatusKey } from "@/lib/delivery/stages";
import type { EmployeeDocument } from "@/lib/employee";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { RiderDetails, RiderList } from "@/services/delivery/riders.service";
import { Facts, phoneHref, Pill, whatsappHref } from "./parts";
import { RiderEditor } from "./RiderEditor";

type Go = (change: Record<string, string | null>) => void;

export function RiderPanel({ id, list, mayEdit, maySettle, go, onClose }: { id: string; list: RiderList; mayEdit: boolean; maySettle: boolean; go: Go; onClose: () => void }) {
  const { data: r, error, refresh } = useFetched<RiderDetails>(`/api/delivery/team/${id}`, [...TOPICS.riders, ...TOPICS.riderMoney]);
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [link, setLink] = useState("");
  const change = (body: Record<string, unknown>, done: string) => run(async () => { await call(`/api/delivery/team/${id}`, "POST", body); await refresh(); }, done);
  if (!r) return <BottomSheet title="Rider" onClose={onClose}>{error ? <Problem text={error} retry={refresh} /> : <Loading />}</BottomSheet>;
  const money = (value: number) => formatCurrency(value, list.currency);
  const s = r.summary;
  const paper = (state: string | null) => (state === "EXPIRED" ? " (expired)" : state === "SOON" ? " (soon)" : "");
  if (editing) return <RiderEditor list={list} rider={r} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void refresh(); }} />;
  return (
    <BottomSheet title={r.name} eyebrow={r.employeeId ?? r.code} onClose={onClose} footer={mayEdit && <div className="flex flex-wrap gap-2"><Button onClick={() => setEditing(true)}>Edit</Button>{r.isActive ? leaving ? <><Button variant="danger" isLoading={busy} onClick={() => void change({ action: "deactivate" }, "Rider switched off").then((ok) => ok && setLeaving(false))}>Yes, switch off</Button><Button variant="outline" onClick={() => setLeaving(false)}>Keep</Button></> : <Button variant="outline" onClick={() => setLeaving(true)}>Switch off</Button> : <Button variant="outline" isLoading={busy} onClick={() => void change({ action: "reactivate" }, "Rider switched on")}>Switch on</Button>}</div>}>
      <div className="space-y-5 text-xs text-zinc-800">
        {leaving && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">The rider can no longer sign in. Orders that have not left the restaurant go back to the list. It is refused while food is on the road. All history stays.</p>}
        <div className="flex flex-wrap items-center gap-1.5"><Pill name={r.status}>{RIDER_STATUS[r.status as RiderStatusKey] ?? r.status}</Pill><span className="text-[11px] text-zinc-500">since {when(r.statusSince)}</span></div>
        <div className="flex flex-wrap gap-1.5"><a className={LINK} href={phoneHref(r.phone)}><Phone className="h-3.5 w-3.5" />Call</a><a className={LINK} href={whatsappHref(r.whatsapp || r.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a><button type="button" className={cn(LINK, "cursor-pointer")} onClick={() => go({ tab: "orders", group: "all", rider: id, page: null })}>All orders</button>{maySettle && <button type="button" className={cn(LINK, "cursor-pointer")} onClick={() => go({ tab: "settlements", rider: id })}>Settle cash</button>}</div>
        {r.isActive && <Field label="Set status" hint="While orders are open, the busy states follow them automatically.">{(p) => <select {...p} disabled={busy} value="" onChange={(e) => void change({ action: "status", status: e.target.value }, "Status changed")} className={FIELD}><option value="" disabled>Choose</option><option value="AVAILABLE">Available</option><option value="ON_BREAK">On break</option><option value="UNAVAILABLE">Unavailable</option><option value="OFFLINE">Offline</option></select>}</Field>}
        {!r.linked && mayEdit && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="font-semibold text-amber-900">This rider cannot sign in yet, because there is no staff account.</p>{list.unlinked.length > 0 ? <div className="mt-2 flex gap-2"><select aria-label="Staff account" value={link} onChange={(e) => setLink(e.target.value)} className={FIELD}><option value="">Choose an account</option>{list.unlinked.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select><Button size="sm" className="h-10" disabled={!link || busy} onClick={() => void change({ action: "link", userId: link }, "Account linked")}>Link</Button></div> : <p className="mt-1 text-amber-900">Create a staff member with the Rider role in Team &amp; Roles first.</p>}</div>}
        <Section title="Last 30 days"><Facts rows={[["Delivered", String(s.delivered)], ["Failed", String(s.failed)], ["On time", s.promised ? `${s.onTime}%` : "–"], ["Average time", s.minutes.total === null ? "–" : `${s.minutes.total} min`], ["Rating", s.rating === null ? "–" : `${s.rating} of 5`], ["Orders now", String(r.active)], ["Cash held", money(r.cash)], ["Pay not settled", r.owed === null ? null : money(r.owed)]]} /></Section>
        <Section title="Vehicle and pay"><Facts rows={[["Vehicle", [r.vehicleColor, r.vehicleModel, r.vehicleType].filter(Boolean).join(" ")], ["Number plate", r.vehicleReg], ["Employment", r.employment.toLowerCase().replaceAll("_", " ")], ["Paid by", r.personal ? (PAY_MODELS[r.payModel as PayModel] ?? r.payModel) : null], ["Most orders at once", r.maxActive ?? `${list.defaultLimit} (general)`], ["Most cash", r.cashLimit === null ? null : money(r.cashLimit)], ["Zones", list.zones.filter((z) => r.zoneIds.includes(z.id)).map((z) => z.name).join(", ") || "Everywhere"]]} /></Section>
        {r.personal && <Section title="Private details"><Facts rows={[["Email", r.personal.email], ["Address", r.personal.address], ["Joined", r.personal.joinedAt && onDay(r.personal.joinedAt)], ["Emergency contact", [r.personal.emergencyName, r.personal.emergencyPhone].filter(Boolean).join(", ")], ["Licence", r.personal.licenceNumber], ["Licence valid until", r.personal.licenceExpiry && `${onDay(r.personal.licenceExpiry)}${paper(r.licence)}`], ["Vehicle papers until", r.personal.vehicleExpiry && `${onDay(r.personal.vehicleExpiry)}${paper(r.vehiclePapers)}`], ["Last sign-in", r.personal.lastLoginAt && when(r.personal.lastLoginAt)]]} /></Section>}
        {r.personal && r.linked && mayEdit && <Section title="Documents"><EmployeeDocumentsField documents={r.personal.documents} onChange={(documents: EmployeeDocument[]) => void change({ action: "documents", documents }, "Documents saved")} /></Section>}
        <Section title="Recent orders">{!r.recent.length ? <p className="text-zinc-500">None yet.</p> : <ul className="divide-y divide-zinc-100">{r.recent.map((d) => <li key={d.id}><button type="button" onClick={() => go({ rider: null, open: d.id })} className="flex w-full cursor-pointer items-center justify-between gap-3 py-2 text-left"><span className="min-w-0"><b className="block break-words">{d.customer}</b><span className="text-[11px] text-zinc-500">{d.orderNumber} · {when(d.at)}</span></span><span className="shrink-0 text-right">{money(d.total)}<span className="block text-[11px] text-zinc-500">{d.leg.toLowerCase().replaceAll("_", " ")}</span></span></button></li>)}</ul>}</Section>
        {r.shifts.length > 0 && <Section title="Shifts"><ul className="space-y-1">{r.shifts.map((x) => <li key={x.id} className="flex justify-between gap-3"><span>{when(x.from)}</span><span className="text-zinc-500">{x.to ? `${Math.floor((x.minutes ?? 0) / 60)} h ${(x.minutes ?? 0) % 60} min` : "Now"}</span></li>)}</ul></Section>}
        {r.settlements.length > 0 && <Section title="Settlements"><ul className="space-y-1">{r.settlements.map((x) => <li key={x.id} className="flex justify-between gap-3"><span>{x.number} · {onDay(x.createdAt)}</span><span>{money(x.cashReceived)} · {x.status.toLowerCase()}</span></li>)}</ul></Section>}
      </div>
    </BottomSheet>
  );
}
