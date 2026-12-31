"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, Clock, KeyRound, MessageCircle, Phone, Star, WifiOff } from "lucide-react";
import { useConnectionStatus } from "@/components/realtime/hooks";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { newRequestId } from "@/features/guest/parts";
import { hasText, type TextKey } from "@/lib/cx/i18n";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { Tracking } from "@/services/delivery/tracking.service";
import { Chat } from "@/features/rider/Chat";
import { DeliveryMap, type Pin } from "../map/DeliveryMap";
import { phoneHref } from "../hub/parts";
import { LanguagePicker, useGuestLanguage, type GuestLanguage } from "./language";

const BOX = "rounded-3xl border border-zinc-200 bg-white p-5 shadow-xs";
const LINKISH = "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50";
type Send = (body: Record<string, unknown>) => Promise<{ reference?: string } | null>;

function Steps({ data, language: { t, clock } }: { data: Tracking; language: GuestLanguage }) {
  const now = data.steps.findLastIndex((s) => s.done);
  return (
    <ol className="space-y-0">
      {data.steps.map((s, i) => (
        <li key={s.key} aria-current={i === now ? "step" : undefined} className="relative flex gap-3 pb-4 text-sm last:pb-0">
          {i < data.steps.length - 1 && <span aria-hidden className={cn("absolute start-[13px] top-7 h-[calc(100%-1.75rem)] w-0.5", i < now ? "bg-emerald-500" : "bg-zinc-200")} />}
          <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold", s.done ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 bg-white text-zinc-500", i === now && !data.over && "ring-4 ring-emerald-100")}>{s.done ? <Check className="h-4 w-4" /> : i + 1}</span>
          <span className={cn("pt-1", i === now ? "font-bold text-zinc-900" : s.done ? "text-zinc-800" : "text-zinc-500")}>{t(`dv${s.key}`)}{s.at && s.done && <span className="ms-2 text-xs font-normal text-zinc-500">{clock(s.at)}</span>}</span>
        </li>))}
    </ol>
  );
}

function LiveMap({ data, language: { t, clock } }: { data: Tracking; language: GuestLanguage }) {
  const { map, position } = data;
  const moving = ["ON_THE_WAY", "ARRIVING"].includes(data.stage);
  const pins = useMemo<Pin[]>(() => !map ? [] : [
    ...(map.pickup ? [{ id: "pickup", at: map.pickup, kind: "restaurant" as const, title: data.restaurant.name }] : []),
    ...(map.home ? [{ id: "home", at: map.home, kind: "home" as const, title: t("dvYou") }] : []),
    ...(position ? [{ id: "rider", at: position, kind: "rider" as const, title: t("dvRiderTitle"), faded: !position.fresh }] : []),
  ], [map, position, data.restaurant.name, t]);
  if (!map || !pins.length) return null;
  const time = position && clock(position.at);
  return (
    <section className={cn(BOX, "space-y-3")}><h2 className="text-sm font-bold text-zinc-900">{t("dvMap")}</h2>
      <DeliveryMap config={map} label={t("dvMap")} pins={pins} className="h-72" fitKey={position ? "rider" : "still"} />
      <p role="status" className="text-xs text-zinc-600">{data.otherStopFirst ? t("dvOther") : position ? <>{t(position.fresh ? "dvMapLive" : "dvMapOld", { time: time! })}{position.demo && <b className="ms-1 text-amber-800">{t("dvMapDemo")}</b>}</> : t(moving ? "dvMapNone" : "dvMapWait")}</p></section>
  );
}

function Report({ data, send, language: { t, lang } }: { data: Tracking; send: Send; language: GuestLanguage }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(newRequestId);
  const [reference, setReference] = useState("");
  if (!data.report) return null;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const done = await send({ action: "report", category, description: text, requestId });
    setBusy(false);
    if (done?.reference) { setReference(done.reference); setOpen(false); setText(""); setRequestId(newRequestId()); }
  };
  return (
    <section className={cn(BOX, "space-y-3 text-xs")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={LINKISH}>{t("dvReport")}</button>
      {reference && <p role="status" className="rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-900">{t("dvReportSent", { ref: reference })}</p>}
      {open && <form onSubmit={(e) => void submit(e)} className="space-y-3"><select required aria-label={t("dvReportWhat")} value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900"><option value="">{t("dvReportWhat")}</option>{data.report.categories.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((c) => <option key={c}>{c}</option>)}</optgroup>)}</select>
        <textarea required minLength={5} maxLength={2000} rows={3} dir={lang === "ur" ? "rtl" : "auto"} aria-label={t("dvReportWhat")} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900" /><Button type="submit" isLoading={busy}>{t("dvReportSend")}</Button></form>}
      {data.report.sent.map((c) => <div key={c.id} className="rounded-xl bg-zinc-50 p-3 text-zinc-700"><b dir="ltr" className="text-zinc-900">{c.reference}</b> · {c.category}{c.response && <p dir="auto" className="mt-1">{c.response}</p>}{c.resolutions.length > 0 && <p className="mt-1 font-semibold text-emerald-800">{c.resolutions.join(", ")}</p>}</div>)}
    </section>
  );
}

function Rate({ data, send, language: { t } }: { data: Tracking; send: Send; language: GuestLanguage }) {
  const [stars, setStars] = useState(data.feedback?.rating ?? 0);
  const [comment, setComment] = useState("");
  const [done, setDone] = useState(!!data.feedback?.rating);
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(newRequestId);
  if (!data.feedback) return null;
  return (
    <section className={cn(BOX, "space-y-3 text-xs")}><h2 className="text-sm font-bold text-zinc-900">{t("dvRate")}</h2>
      <div className="flex gap-1" role="group" aria-label={t("dvRate")}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={t("dvStars", { n })} aria-pressed={stars === n} onClick={() => { setStars(n); setDone(false); }} className="flex h-11 w-11 cursor-pointer items-center justify-center"><Star className={cn("h-7 w-7", n <= stars ? "fill-amber-400 text-amber-500" : "text-zinc-300")} /></button>)}</div>
      {done ? <p role="status" className="font-semibold text-emerald-800">{t("dvThanks")}</p> : stars > 0 && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); setBusy(true); void send({ action: "feedback", rating: stars, comment, requestId }).then((ok) => { setBusy(false); if (ok) setDone(true); }); }}><textarea rows={2} maxLength={1000} dir="auto" aria-label={t("dvRateNote")} placeholder={t("dvRateNote")} value={comment} onChange={(e) => setComment(e.target.value)} className="w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900" /><Button type="submit" isLoading={busy}>{t("dvReportSend")}</Button></form>}</section>
  );
}

export function TrackingPage({ first }: { first: Tracking }) {
  const { toast } = useToast();
  const url = `/api/public/delivery/track/${first.orderId}`;
  const { data: live, refresh } = useFetched<Tracking>(url, TOPICS.tracking);
  const data = live ?? first;
  const language = useGuestLanguage(data.restaurant.slug, data.restaurant.timezone);
  const { t, dir, clock, lang } = language;
  const status = useConnectionStatus();
  const [chatting, setChatting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stopped] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("payment") === "cancelled");
  const { restaurant, rider, bill, code } = data;
  const money = (v: number) => formatCurrency(v, restaurant.currency);
  const send: Send = async (body) => {
    try { const answer = await call<{ reference?: string }>(url, "POST", body); await refresh(); return answer ?? {}; } catch (problem) { toast({ variant: "error", title: messageOf(problem) }); return null; }
  };
  const pay = async () => {
    setBusy(true);
    try { window.location.href = (await call<{ checkoutUrl: string }>("/api/payments/checkout", "POST", { orderId: data.orderId })).checkoutUrl; } catch (problem) { toast({ variant: "error", title: messageOf(problem) }); setBusy(false); }
  };
  const row = (label: TextKey, value: number, strong = false) => <p className={cn("flex justify-between gap-3", strong && "border-t border-zinc-100 pt-2 text-sm font-extrabold text-zinc-900")}><span>{t(label)}</span><span>{money(value)}</span></p>;
  const headline = data.cancelled ? t("dvCancelled") : data.failed ? t("dvFailed") : data.delivered && data.deliveredAt ? t("dvDoneAt", { time: clock(data.deliveredAt) }) : t(hasText(`dv${data.steps.findLast((s) => s.done)?.key}`) ? (`dv${data.steps.findLast((s) => s.done)!.key}` as TextKey) : "dvRECEIVED");
  return (
    <main dir={dir} lang={lang === "ur" ? "ur" : "en"} className="min-h-screen bg-[#f8f7f4] px-4 py-6 text-zinc-900">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className={cn(BOX, "space-y-4")}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3">{restaurant.logoUrl && <Image src={restaurant.logoUrl} alt="" width={96} height={96} unoptimized className="h-12 w-12 shrink-0 rounded-2xl border border-zinc-200 object-cover" />}<div className="min-w-0"><p className="font-bold break-words">{restaurant.name}</p><p className="text-xs text-zinc-500">{t("dvTrack")} · <span dir="ltr" className="font-mono">{data.orderNumber}</span></p></div></div><LanguagePicker language={language} /></div>
          <div role="status" className={cn("rounded-2xl border p-4", data.cancelled || data.failed ? "border-rose-200 bg-rose-50 text-rose-900" : data.delivered ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-amber-200 bg-amber-50 text-amber-950")}>
            <h1 className="text-lg font-extrabold">{headline}</h1>
            {data.eta && <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold"><Clock className="h-4 w-4 shrink-0" />{t("dvExpected", { from: clock(data.eta.from, !!data.scheduled), to: clock(data.eta.to) })}</p>}
            {data.scheduled?.to && !data.over && <p className="mt-1 text-xs">{t("dvPlanned", { from: clock(data.scheduled.from, true), to: clock(data.scheduled.to) })}</p>}
            {data.eta && <p className="mt-1 text-xs">{data.eta.late ? t("dvLate") : t("dvEstimate")}</p>}{data.delayNote && <p dir="auto" className="mt-1 text-xs font-semibold">{data.delayNote}</p>}
          </div>
          <p className="text-[11px] text-zinc-500">{t("dvUpdated", { time: clock(data.updatedAt) })}</p>
          {status === "disconnected" && <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800"><WifiOff className="h-3.5 w-3.5" />{t("dvOffline")}</p>}
        </header>
        {stopped && data.canPayOnline && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">{t("dvPayCancelled")}</p>}
        {code && <section className={cn(BOX, "text-center")}><h2 className="flex items-center justify-center gap-1.5 text-sm font-bold"><KeyRound className="h-4 w-4 text-amber-600" />{t("dvCode")}</h2>{code.code ? <><p dir="ltr" className="my-2 font-mono text-3xl font-extrabold tracking-[0.3em]">{code.code}</p><p className="text-xs text-zinc-600">{t("dvCodeHint")}</p></> : <><p className="my-2 text-xs text-zinc-600">{t("dvCodeOld")}</p><Button size="sm" className="h-10" onClick={() => void send({ action: "newCode" })}>{t("dvCodeNew")}</Button></>}</section>}
        <LiveMap data={data} language={language} />
        {rider && <section className={cn(BOX, "space-y-3 text-xs")}><h2 className="text-sm font-bold">{t("dvRiderTitle")}</h2><p className="text-sm font-semibold">{rider.name}<span className="block text-xs font-normal text-zinc-500">{[rider.vehicle, rider.plate].filter(Boolean).join(" · ")}</span></p><div className="flex flex-wrap gap-2">{rider.phone && <a href={phoneHref(rider.phone)} className={LINKISH}><Phone className="h-3.5 w-3.5" />{t("dvCall")}</a>}{data.chat && <button type="button" aria-expanded={chatting} onClick={() => setChatting(!chatting)} className={LINKISH}><MessageCircle className="h-3.5 w-3.5" />{t("dvChat")}</button>}</div>{chatting && data.chat && <Chat url={`${url}/chat`} me="CUSTOMER" label={t("dvChat")} placeholder={t("dvWrite")} send={t("dvReportSend")} />}</section>}
        {!data.cancelled && <section className={BOX}><Steps data={data} language={language} /></section>}
        <Rate data={data} send={send} language={language} />
        <section className={cn(BOX, "space-y-2 text-xs text-zinc-600")}><h2 className="text-sm font-bold text-zinc-900">{t("dvBill", { n: "" })}<span dir="ltr" className="font-mono">{data.orderNumber}</span></h2>
          {data.items.map((i) => <p key={i.id} className="flex justify-between gap-3"><span dir="auto" className="min-w-0 break-words">{i.quantity} × {i.name}</span><span>{money(i.unitPrice * i.quantity)}</span></p>)}
          <div className="space-y-1.5 border-t border-zinc-100 pt-2">{row("dvFood", bill.subtotal)}{bill.discount > 0 && row("dvDiscount", -bill.discount)}{bill.tax > 0 && row("dvTax", bill.tax)}{bill.service > 0 && row("dvService", bill.service)}<p className="flex justify-between"><span>{t("dvFee")}</span><span>{bill.originalFee > bill.fee && <s className="me-1.5 text-zinc-400">{money(bill.originalFee)}</s>}{bill.fee ? money(bill.fee) : t("dvFree")}</span></p>{bill.tip > 0 && row("dvTip", bill.tip)}{row("dvTotal", bill.total, true)}{bill.due > 0 ? <p className="flex justify-between font-bold text-amber-800"><span>{t(data.payment === "CASH" ? "dvDueCash" : "dvDue")}</span><span>{money(bill.due)}</span></p> : bill.paid > 0 && <p className="font-bold text-emerald-700">{t("dvPaid")}</p>}</div>
          {data.canPayOnline && <Button className="w-full" isLoading={busy} onClick={() => void pay()}>{t("dvPayNow")}</Button>}
          {data.address && <p dir="auto" className="border-t border-zinc-100 pt-2"><b className="text-zinc-900">{t("dvYou")}</b><br />{data.customerName && `${data.customerName}, `}{data.address}</p>}</section>
        <Report data={data} send={send} language={language} />
        <footer className="flex flex-wrap justify-center gap-2 pb-6">{restaurant.phone && <a href={phoneHref(restaurant.phone)} className={LINKISH}><Phone className="h-3.5 w-3.5" />{t("dvCallShop")}</a>}<Link href={`/delivery/${restaurant.slug}`} className={LINKISH}>{t("dvAgain")}</Link></footer>
      </div>
    </main>
  );
}
