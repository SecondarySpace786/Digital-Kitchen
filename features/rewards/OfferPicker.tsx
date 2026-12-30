"use client";

import React, { useState } from "react";
import { Gift, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { CxLanguage, Translate } from "@/lib/cx/i18n";
import { cn } from "@/lib/utils";
import { NO_OFFERS, type OfferChoice, type OfferQuote } from "./useOffers";
import { isMember, type RewardsData } from "./useRewards";
import { benefitWords } from "./words";

export interface OfferWords { t: Translate; lang: CxLanguage; money: (amount: number) => string }

const INPUT = "min-h-10 w-full min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-amber-500";

/** Coupon, rewards and points for one order. The server decides what they are worth. */
export function OfferPicker({ words, rewards, choice, onChange, state }: { words: OfferWords; rewards: RewardsData; choice: OfferChoice; onChange: (choice: OfferChoice) => void; state: OfferQuote }) {
  const { t, lang, money } = words;
  const [code, setCode] = useState(choice.couponCode);
  const me = isMember(rewards.me) ? rewards.me : null;
  const ready = me?.vouchers.filter((v) => v.status === "ACTIVE") ?? [];
  const { redeem } = rewards.program;
  const canPay = !!me && redeem.pointValue > 0 && me.points > 0 && me.points >= redeem.minPoints;
  const problems = state.waiting ? [] : state.quote?.problems ?? [];
  const say = (message: string) => (lang === "en" ? message : t("offersProblem"));

  return (
    <section aria-label={t("offersTitle")} className="space-y-2.5 rounded-2xl border border-zinc-200 bg-white p-3 text-xs">
      <h3 className="flex items-center gap-1.5 font-bold text-zinc-900"><Gift className="h-3.5 w-3.5 text-amber-600" />{t("offersTitle")}</h3>
      {choice.couponCode ? (
        <p className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-1 font-semibold text-amber-900"><span dir="ltr" className="font-mono break-all">{choice.couponCode}</span><button type="button" aria-label={`${t("remove")}: ${choice.couponCode}`} onClick={() => { setCode(""); onChange({ ...choice, couponCode: "" }); }} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center"><X className="h-4 w-4" /></button></p>
      ) : (
        <div className="flex gap-2">
          <input dir="ltr" value={code} maxLength={40} autoCapitalize="characters" autoComplete="off" onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onChange({ ...choice, couponCode: code.trim() }); } }} placeholder={t("offersCode")} aria-label={t("offersCode")} className={cn(INPUT, "font-mono rtl:text-right")} />
          <Button variant="outline" disabled={!code.trim()} onClick={() => onChange({ ...choice, couponCode: code.trim() })}>{t("offersApply")}</Button>
        </div>
      )}
      {!choice.couponCode && !!me?.coupons.length && <div className="flex flex-wrap gap-1.5">{me.coupons.map((c) => <button key={c.id} type="button" onClick={() => { setCode(c.code); onChange({ ...choice, couponCode: c.code }); }} className="min-h-9 cursor-pointer rounded-full border border-dashed border-amber-400 px-3 font-semibold text-amber-900"><span dir="ltr">{c.code}</span> · {benefitWords(t, c.type, c.config, money)}</button>)}</div>}
      {ready.length > 0 && <ul className="space-y-1.5">{ready.map((v) => {
        const on = choice.voucherIds.includes(v.id);
        return <li key={v.id}><label className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2", on ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-zinc-200 text-zinc-700")}><span className="min-w-0"><b dir="auto" className="block break-words">{v.name}</b><span>{benefitWords(t, v.type, v.config, money)}{v.minOrder > 0 && ` · ${t("rwMinOrder", { n: money(v.minOrder) })}`}</span></span><input type="checkbox" checked={on} onChange={() => onChange({ ...choice, voucherIds: on ? choice.voucherIds.filter((id) => id !== v.id) : [...choice.voucherIds, v.id] })} className="h-4 w-4 shrink-0 accent-emerald-600" /></label></li>;
      })}</ul>}
      {canPay && <label className="flex items-center justify-between gap-3"><span className="text-zinc-700">{t("offersPayPoints", { n: me.points })}</span><input type="number" inputMode="numeric" min={0} max={me.points} step={1} value={choice.points || ""} onChange={(e) => onChange({ ...choice, points: Math.max(0, Math.min(me.points, Math.trunc(Number(e.target.value) || 0))) })} className={cn(INPUT, "!w-24 shrink-0")} /></label>}
      <div aria-live="polite">
        {problems.map((p) => <p key={p.kind + p.refId} className="font-semibold text-rose-700">{say(p.message)}</p>)}
        {state.error && <p className="font-semibold text-rose-700">{state.error} <button type="button" onClick={state.retry} className="min-h-9 cursor-pointer underline">{t("rwRetry")}</button></p>}
      </div>
      {problems.length > 0 && <button type="button" onClick={() => { setCode(""); onChange(NO_OFFERS); }} className="min-h-9 cursor-pointer font-semibold text-zinc-600 underline">{t("remove")}</button>}
    </section>
  );
}

/** One row for each thing that lowered the price. */
export function OfferRows({ words, state }: { words: OfferWords; state: OfferQuote }) {
  const { t, money } = words;
  const { quote } = state;
  if (!quote) return null;
  const name = (b: (typeof quote.benefits)[number]) => (b.kind === "LEVEL" ? t("offersLevel") : b.kind === "POINTS" ? t("offersPoints", { n: quote.pointsUsed }) : b.kind === "COUPON" ? b.label.replace(/^Coupon /, "") : b.label);
  return (
    <>
      {quote.freeDishes.length > 0 && <p className="font-semibold text-emerald-700">{t("offersFree", { names: quote.freeDishes.map((d) => (d.quantity > 1 ? `${d.quantity}× ${d.name}` : d.name)).join(", ") })}</p>}
      {quote.benefits.filter((b) => b.amount + b.delivery > 0).map((b) => <div key={b.kind + b.refId} className="flex items-start justify-between gap-3 text-xs text-emerald-700"><span dir="auto" className="min-w-0 break-words">{name(b)}</span><span className="shrink-0 tabular-nums">-{money(b.amount + b.delivery)}</span></div>)}
    </>
  );
}
