"use client";

import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Bell, FileText, LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { Blank, CARD, FIELD, Loading, onDay, Pager, Problem, Section, when } from "@/features/complaints/parts";
import { call, useFetched } from "@/features/complaints/request";
import { Facts, Pill } from "@/features/delivery/hub/parts";
import { DeliveryMap, type Pin } from "@/features/delivery/map/DeliveryMap";
import { HERE_TEXT } from "@/features/delivery/map/useHere";
import { LINK, useAction } from "@/features/loyalty/shared";
import { PAY_MODELS, type PayModel } from "@/lib/delivery/money";
import { RIDER_STATUS, type RiderStatusKey } from "@/lib/delivery/stages";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency, wrappable } from "@/lib/utils";
import type { riderHistory, RiderHome, RiderMoney, riderNotices, RiderProfileView } from "@/services/delivery/rider-work.service";
import { JobCard } from "./JobCard";
import { useShareLocation, type ShareState } from "./useShareLocation";

const TABS = [["home", "My orders"], ["map", "Map"], ["cash", "Cash"], ["earnings", "Earnings"], ["history", "History"], ["alerts", "Alerts"], ["profile", "Profile & shifts"]] as const;
const SHARE_TEXT: Record<ShareState, string> = { OFF: "Your location is not shared.", ASKING: "Finding your position...", LIVE: "Sharing your location. Keep this page open.", WAITING: "No new position. Go near a window or outdoors.", NO_NETWORK: "No internet. Sharing goes on when you are back online.", ...HERE_TEXT };
const words = (text: string) => text.toLowerCase().replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase());

function Duty({ home, share, refresh }: { home: RiderHome; share: ReturnType<typeof useShareLocation>; refresh: () => unknown }) {
  const { busy, run } = useAction();
  const { rider, shiftSince } = home;
  const post = (url: string, body: unknown, done: string) => run(async () => { await call(url, "POST", body); await refresh(); window.dispatchEvent(new Event("tableos-shift-updated")); }, done);
  return (
    <section className={cn(CARD, "space-y-3 text-xs")} aria-label="Shift">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex flex-wrap items-center gap-2 text-sm font-bold text-zinc-900"><Pill name={rider.status}>{RIDER_STATUS[rider.status as RiderStatusKey] ?? rider.status}</Pill>{shiftSince ? `On shift since ${when(shiftSince).split(", ").at(-1)}` : "Not on shift"}</p>
        <Button size="sm" className="h-10" variant={shiftSince ? "outline" : "primary"} isLoading={busy} onClick={() => void post("/api/staff/shifts", { action: shiftSince ? "CLOCK_OUT" : "CLOCK_IN" }, shiftSince ? "Shift ended" : "Shift started")}>{shiftSince ? "End shift" : "Start shift"}</Button></div>
      {shiftSince && <div className="flex flex-wrap gap-2">
        <select aria-label="My status" disabled={busy} value={["ON_BREAK", "UNAVAILABLE", "OFFLINE"].includes(rider.status) ? rider.status : "AVAILABLE"} onChange={(e) => void post("/api/rider", { action: "status", status: e.target.value }, "Status changed")} className={cn(FIELD, "w-auto")}><option value="AVAILABLE">Ready for orders</option><option value="ON_BREAK">On break</option><option value="UNAVAILABLE">Not available</option><option value="OFFLINE">Offline</option></select>
        <Button size="sm" className="h-10" variant={share.on ? "outline" : "primary"} leftIcon={<LocateFixed className="h-3.5 w-3.5" />} onClick={share.on ? share.stop : share.start}>{share.on ? "Stop sharing location" : "Share my location"}</Button></div>}
      {(shiftSince || share.on) && <p role="status" className={cn("flex items-start gap-1.5", share.state === "LIVE" ? "text-emerald-800" : share.state === "OFF" ? "text-zinc-600" : "font-semibold text-amber-900")}><span aria-hidden className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", share.state === "LIVE" ? "bg-emerald-600" : share.state === "OFF" ? "bg-zinc-400" : "bg-amber-500")} />{SHARE_TEXT[share.state]}</p>}
      {!share.on && shiftSince && <p className="text-zinc-500">The restaurant sees where you are while you are on shift. A customer sees it only while you drive to them. It stops when your shift ends or you sign out.</p>}
    </section>
  );
}

function Orders({ home, refresh }: { home: RiderHome; refresh: () => unknown }) {
  const { busy, run } = useAction();
  const { jobs } = home;
  const offers = jobs.filter((j) => j.riderStep === "OFFERED");
  const mine = jobs.filter((j) => j.riderStep !== "OFFERED");
  const move = (from: number, to: number) => { const ids = mine.map((j) => j.id); [ids[from], ids[to]] = [ids[to], ids[from]]; void run(async () => { await call("/api/rider", "POST", { action: "stops", stops: ids }); await refresh(); }, "Order of stops saved"); };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2 text-center">{([["Open", String(jobs.length)], ["Delivered today", String(home.today.delivered)], ["Earned today", formatCurrency(home.today.earned, home.currency)]] as const).map(([label, value]) => <div key={label} className="min-w-0 rounded-2xl border border-zinc-200 bg-white p-3"><p className="text-[10px] text-zinc-500">{label}</p><p className="text-sm font-bold break-words text-zinc-900 tabular-nums sm:text-base">{wrappable(value)}</p></div>)}</div>
      {offers.length > 0 && <section aria-label="Assigned" className="space-y-3"><h2 className="text-sm font-bold text-zinc-900">Waiting for your answer</h2>{offers.map((j) => <JobCard key={j.id} job={j} home={home} refresh={refresh} />)}</section>}
      <section aria-label="Active" className="space-y-3"><h2 className="text-sm font-bold text-zinc-900">Active orders{mine.length > 1 && <span className="ml-1.5 text-[11px] font-normal text-zinc-500">{home.planned ? "In the order you or your manager chose" : "Nearest first. This is a suggestion, not a measured route."}</span>}</h2>
        {!mine.length && !offers.length ? <Blank>{home.shiftSince ? "No orders now. New ones appear here by themselves." : "Start your shift to receive orders."}</Blank> : mine.map((j, i) => <JobCard key={j.id} job={j} home={home} position={mine.length > 1 ? i + 1 : undefined} refresh={refresh}>{mine.length > 1 && <div className="flex justify-end gap-1 border-t border-zinc-100 pt-2"><Button size="sm" variant="ghost" className="h-9" disabled={busy || i === 0} onClick={() => move(i, i - 1)} aria-label="Earlier"><ArrowUp className="h-3.5 w-3.5" />Earlier</Button><Button size="sm" variant="ghost" className="h-9" disabled={busy || i === mine.length - 1} onClick={() => move(i, i + 1)} aria-label="Later"><ArrowDown className="h-3.5 w-3.5" />Later</Button></div>}</JobCard>)}</section>
      {home.unpaid.length > 0 && <section className="space-y-3"><h2 className="text-sm font-bold text-zinc-900">Delivered, cash still open</h2>{home.unpaid.map((j) => <JobCard key={j.id} job={j} home={home} refresh={refresh} />)}</section>}
    </div>
  );
}

function RiderMap({ home, share }: { home: RiderHome; share: ReturnType<typeof useShareLocation> }) {
  const me = share.spot ?? home.spot;
  const pins = useMemo<Pin[]>(() => [
    ...(home.restaurant.pickup ? [{ id: "pickup", at: home.restaurant.pickup, kind: "restaurant" as const, title: home.restaurant.name }] : []),
    ...home.jobs.flatMap((j, i): Pin[] => (j.point ? [{ id: j.id, at: j.point, kind: "home", text: String(i + 1), title: `${j.customerName}, ${j.address}` }] : [])),
    ...(me ? [{ id: "me", at: me, kind: "rider" as const, title: "You", faded: !share.on }] : []),
  ], [home, me, share.on]);
  return <div className="space-y-2"><DeliveryMap config={home.map} label="My deliveries" pins={pins} fitKey={home.jobs.map((j) => j.id).join()} className="h-[65dvh] min-h-80" /><p className="text-[11px] text-zinc-500">Numbers are your stops in order. Tap Directions on an order to drive there with your maps app.</p></div>;
}

function Money({ part }: { part: "cash" | "earnings" }) {
  const { data: m, error, refresh } = useFetched<RiderMoney>("/api/rider?view=money", TOPICS.riderMoney);
  const [disputing, setDisputing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const { busy, run } = useAction();
  if (!m) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const money = (v: number) => formatCurrency(v, m.currency);
  const list = (rows: { id: string; label: string; note: string | null; at: string; amount: number }[]) => (!rows.length ? <Blank>Nothing yet.</Blank> : <ul className="divide-y divide-zinc-100">{rows.map((r) => <li key={r.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><b className="block text-zinc-900">{r.label}</b><span className="block text-[11px] break-words text-zinc-500">{when(r.at)}{r.note && ` · ${r.note}`}</span></span><b className="shrink-0 text-zinc-900 tabular-nums">{money(r.amount)}</b></li>)}</ul>);
  if (part === "earnings") return (
    <div className="space-y-4 text-xs">
      <section className={CARD}><p className="text-zinc-500">Pay not paid out yet</p><p className="text-2xl font-bold text-zinc-900 tabular-nums">{money(m.open.earnings + m.open.tips + m.open.bonuses - m.open.deductions)}</p><p className="mt-1 text-zinc-500">{m.paidBy === "PAYROLL" ? "It goes out with your salary." : "It is paid when your cash is settled."} The cash you collect from customers is not part of it.</p></section>
      <section className={CARD}><Facts rows={[["Paid by", PAY_MODELS[m.pay.payModel as PayModel] ?? m.pay.payModel], m.pay.monthlySalary > 0 && ["Monthly salary", money(m.pay.monthlySalary)], m.pay.perDelivery > 0 && ["For each delivery", money(m.pay.perDelivery)], m.pay.perKm > 0 && ["For each km", money(m.pay.perKm)], m.pay.feePercent > 0 && ["Share of the fee", `${m.pay.feePercent}%`]]} /></section>
      <section className={CARD}><Section title="Last entries">{list(m.earnings.map((e) => ({ id: e.id, label: `${words(e.kind)} · ${words(e.status)}`, note: e.note, at: e.at, amount: e.amount })))}</Section></section>
    </div>
  );
  return (
    <div className="space-y-4 text-xs">
      <section className={CARD}><p className="text-zinc-500">Customers&apos; cash you hold</p><p className={cn("text-2xl font-bold tabular-nums", m.limit && m.cashHeld >= m.limit ? "text-rose-700" : "text-zinc-900")}>{money(m.cashHeld)}</p><p className="mt-1 text-zinc-500">It belongs to the restaurant. Hand it in at the counter.{m.limit ? ` Your limit is ${money(m.limit)}.` : ""}</p></section>
      <section className={CARD}><Section title="Settlements">{!m.settlements.length ? <Blank>No settlements yet.</Blank> : <ul className="divide-y divide-zinc-100">{m.settlements.map((s) => <li key={s.id} className="space-y-2 py-2.5"><div className="flex flex-wrap items-center justify-between gap-2"><span><b className="text-zinc-900">{s.number}</b> · {onDay(s.createdAt)}<span className="block text-zinc-500">{money(s.cashReceived)} handed in{s.outstanding > 0 && `, ${money(s.outstanding)} still owed`}</span></span><Pill name={s.status}>{words(s.status)}</Pill></div>{s.disputeNote && <p className="whitespace-pre-line text-rose-800">{s.disputeNote}</p>}
        <div className="flex flex-wrap gap-1.5"><a className={LINK} href={`/api/rider?view=receipt&id=${s.id}`} target="_blank"><FileText className="h-3.5 w-3.5" />Receipt</a>{!["DISPUTED", "CANCELLED"].includes(s.status) && <Button size="sm" variant="ghost" className="h-8" onClick={() => { setDisputing(disputing === s.id ? null : s.id); setReason(""); }}>Something is wrong</Button>}</div>
        {disputing === s.id && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await call("/api/rider", "POST", { action: "dispute", id: s.id, reason }); await refresh(); setDisputing(null); }, "Your manager will check it"); }}><input aria-label="What is wrong" placeholder="What is wrong?" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD} /><Button type="submit" size="sm" className="h-10" isLoading={busy}>Send</Button></form>}</li>)}</ul>}</Section></section>
      <section className={CARD}><Section title="Cash in and out">{list(m.cash.map((c) => ({ id: c.id, label: words(c.kind), note: c.note, at: c.at, amount: c.amount })))}</Section></section>
    </div>
  );
}

function History() {
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useFetched<Awaited<ReturnType<typeof riderHistory>>>(`/api/rider?view=history&page=${page}`, TOPICS.riderMoney);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const money = (v: number) => formatCurrency(v, data.currency);
  return <section className={cn(CARD, "text-xs")}>{!data.rows.length ? <Blank>No finished orders yet.</Blank> : <ul className="divide-y divide-zinc-100">{data.rows.map((r) => <li key={r.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0"><b className="font-mono text-zinc-900">{r.orderNumber}</b><span className="block text-[11px] text-zinc-500">{[when(r.at), r.zone, r.km !== null && `${r.km} km`].filter(Boolean).join(" · ")}</span></span><span className="shrink-0 text-right"><Pill name={r.leg}>{words(r.leg)}</Pill><span className="mt-0.5 block text-[11px] text-zinc-600">Earned {money(r.earned)}</span></span></li>)}</ul>}<Pager page={page} size={20} total={data.total} onPage={setPage} /></section>;
}

function Alerts() {
  const { data, error, refresh } = useFetched<Awaited<ReturnType<typeof riderNotices>>>("/api/rider?view=notices", TOPICS.rider);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  return <section className={cn(CARD, "text-xs")}>{!data.notices.length ? <Blank>No alerts.</Blank> : <ul className="divide-y divide-zinc-100">{data.notices.map((n) => <li key={n.id} className={cn("flex items-start gap-2.5 py-2.5", n.ended && "opacity-60")}><Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" /><span className="min-w-0"><b className="text-zinc-900">{n.title}</b><span className="block break-words text-zinc-600">{n.message}</span><span className="text-[11px] text-zinc-500">{when(n.at)}</span></span></li>)}</ul>}</section>;
}

function Profile() {
  const { data: p, error, refresh } = useFetched<RiderProfileView>("/api/rider?view=profile", TOPICS.riders);
  if (!p) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  return <div className="space-y-4 text-xs"><section className={CARD}><Section title={p.name}><Facts rows={[["Phone", p.phone], ["Employee ID", p.employeeId], ["Employment", words(p.employment)], ["Joined", p.joinedAt && onDay(p.joinedAt)], ["Vehicle", p.vehicle], ["Number plate", p.plate], ["Licence valid until", p.licenceExpiry && onDay(p.licenceExpiry)], ["Vehicle papers until", p.vehicleExpiry && onDay(p.vehicleExpiry)], ["Emergency contact", [p.emergencyName, p.emergencyPhone].filter(Boolean).join(", ")]]} /><p className="text-zinc-500">Ask your manager to change these details.</p></Section></section>
    <section className={CARD}><Section title="Last shifts">{!p.shifts.length ? <Blank>No shifts yet.</Blank> : <ul className="space-y-1.5">{p.shifts.map((s) => <li key={s.id} className="flex justify-between gap-3"><span>{when(s.from)}</span><span className="text-zinc-500">{s.to ? `${Math.floor((s.minutes ?? 0) / 60)} h ${(s.minutes ?? 0) % 60} min` : "Now"}</span></li>)}</ul>}</Section></section></div>;
}

export function RiderWorkspace({ first }: { first: RiderHome }) {
  const { toast } = useToast();
  const { params, go } = useUrlState();
  const { data, error, refresh } = useFetched<RiderHome>("/api/rider", TOPICS.rider);
  const home = data ?? first;
  const share = useShareLocation({ everySeconds: home.rules.gpsSeconds, resume: home.rider.sharing, onStopped: (title) => toast({ variant: "info", title }) });
  const tab = TABS.find(([id]) => id === params.get("tab"))?.[0] ?? "home";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div><h1 className="text-xl font-bold tracking-tight text-zinc-900">Hello {home.rider.name}</h1><p className="text-xs text-zinc-500">Your deliveries at {home.restaurant.name}.</p></div>
      {error && <Problem text={error} retry={refresh} />}
      <Duty home={home} share={share} refresh={refresh} />
      <UrlTabs label="Rider workspace" tabs={TABS} current={tab} onOpen={(next) => go({ tab: next })} />
      <div key={tab} className="motion-enter">{tab === "home" ? <Orders home={home} refresh={refresh} /> : tab === "map" ? <RiderMap home={home} share={share} /> : tab === "cash" || tab === "earnings" ? <Money part={tab} /> : tab === "history" ? <History /> : tab === "alerts" ? <Alerts /> : <Profile />}</div>
    </div>
  );
}
