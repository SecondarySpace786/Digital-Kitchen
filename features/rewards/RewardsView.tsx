"use client";

import { sizedImage } from "@/lib/image-url";
import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Gift, Lock, Stamp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { MembershipCard } from "@/features/loyalty/MembershipCard";
import type { TextKey } from "@/lib/cx/i18n";
import { newRequestId } from "@/features/marketing/api";
import { CONSENT_CHANNELS, type ConsentChannel } from "@/lib/loyalty/campaigns";
import { cn } from "@/lib/utils";
import type { RewardAction } from "@/services/loyalty/customer-rewards.service";
import type { OfferWords } from "./OfferPicker";
import { isMember, type MemberMe, type Rewards, type RewardsData } from "./useRewards";
import { benefitWords } from "./words";

const CARD = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs";
const INPUT = "min-h-11 w-full min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-amber-500";
const LOCALE = { en: "en-GB", roman: "en-GB", ur: "ur-PK" };

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => <section className={CARD}><h2 className="text-sm font-bold text-zinc-900">{title}</h2><div className="mt-3">{children}</div></section>;
/** Longer lists stay folded, so the page is easy to scan on a phone. */
const Fold = ({ title, children }: { title: string; children: React.ReactNode }) => <details className={cn(CARD, "group")}><summary className="-m-4 flex min-h-12 cursor-pointer items-center p-4 text-sm font-bold text-zinc-900">{title}</summary><div className="mt-5">{children}</div></details>;
const Quiet = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-zinc-500">{children}</p>;

function DayPicker({ label, value, busy, words, onSave }: { label: string; value: { month: number; day: number } | null; busy: boolean; words: OfferWords; onSave: (value: { month: number; day: number }) => void }) {
  const { t, lang } = words;
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const nameOf = (m: number) => new Date(2024, m - 1, 1).toLocaleDateString(LOCALE[lang], { month: "long" });
  if (value) return <p className="flex justify-between gap-3 text-xs text-zinc-700"><span>{label}</span><b>{value.day} {nameOf(value.month)}</b></p>;
  return (
    <form className="grid grid-cols-[4.5rem_1fr_auto] items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ month: Number(month), day: Number(day) }); }}>
      <p className="col-span-3 text-xs font-semibold text-zinc-700">{label}</p>
      <input required type="number" inputMode="numeric" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} placeholder={t("rwDay")} aria-label={`${label}: ${t("rwDay")}`} className={INPUT} />
      <select required value={month} onChange={(e) => setMonth(e.target.value)} aria-label={`${label}: ${t("rwMonth")}`} className={INPUT}><option value="">{t("rwMonth")}</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{nameOf(i + 1)}</option>)}</select>
      <Button type="submit" variant="outline" disabled={busy || !day || !month} className="h-11">{t("save")}</Button>
    </form>
  );
}

function StampRow({ card, words }: { card: MemberMe["cards"][number]; words: OfferWords }) {
  const { t } = words;
  return (
    <li>
      <p dir="auto" className="rtl:text-right text-xs font-bold break-words text-zinc-900">{card.name}</p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="img" aria-label={t("rwStampsLeft", { n: card.current, total: card.target })}>
        {card.target <= 20 ? Array.from({ length: card.target }, (_, i) => <span key={i} className={cn("grid h-8 w-8 place-items-center rounded-full border-2", i < card.current ? "motion-pop border-amber-600 bg-amber-600 text-white" : "border-dashed border-zinc-300 text-zinc-300")}><Stamp className="h-3.5 w-3.5" /></span>)
          : <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${(card.current / card.target) * 100}%` }} /></div>}
      </div>
      <p className="mt-1.5 text-[11px] text-zinc-600">{card.finished ? t("rwStampDone") : t("rwStampsLeft", { n: card.current, total: card.target })} · {t("rwStampReward", { name: card.reward })}</p>
    </li>
  );
}

function HowItWorks({ data, words, open }: { data: RewardsData; words: OfferWords; open: boolean }) {
  const { t, money } = words;
  const { earn, redeem, levels } = data.program;
  const lines = [
    earn.mode === "FLAT" ? t("rwHowFlat", { n: earn.flatPoints }) : t("rwHowSpend", { spend: money(earn.spendPer), n: earn.pointsPer }), t("rwHowStore"),
    redeem.pointValue > 0 && t("rwHowValue", { n: money(redeem.pointValue) }), earn.reviewPoints > 0 && t("rwHowReview", { n: earn.reviewPoints }), earn.expiryDays && t("rwHowExpiry", { n: earn.expiryDays }),
  ].filter(Boolean);
  const Wrap = open ? Block : Fold;
  return (
    <Wrap title={t("rwHow")}>
      <ol className="list-decimal space-y-1.5 ps-4 text-xs text-zinc-700">{lines.map((line) => <li key={String(line)}>{line}</li>)}</ol>
      {levels.length > 0 && <><h3 className="mt-4 text-xs font-bold text-zinc-900">{t("rwLevels")}</h3><ul className="mt-2 space-y-2 text-xs">{levels.map((l) => <li key={l.id} className="flex items-start gap-2"><span aria-hidden className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.color }} /><span className="min-w-0 break-words text-zinc-600"><b className="text-zinc-900">{l.name}</b> {[l.multiplier !== 1 && t("rwMultiplier", { n: l.multiplier }), l.discountPercent > 0 && t("rwEveryOrder", { n: l.discountPercent }), ...l.benefits].filter(Boolean).join(" · ")}</span></li>)}</ul></>}
    </Wrap>
  );
}

export function RewardsView({ rewards, words, slug, invite = "", chosen, onUse, identity }: {
  rewards: Rewards; words: OfferWords; slug: string; invite?: string; chosen: { couponCode: string; voucherIds: string[] }; onUse?: (use: { voucherId?: string; couponCode?: string }) => void; identity: React.ReactNode;
}) {
  const { t, lang, money } = words;
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(invite);
  const claimId = useRef({ reward: "", id: "" });
  const { data, act } = rewards;
  const me = data && isMember(data.me) ? data.me : null;
  const unread = me?.messages.filter((m) => !m.readAt).map((m) => m.id).join() ?? "";
  const seen = useRef(new Set<string>());
  useEffect(() => {
    for (const messageId of unread.split(",").filter((id) => id && !seen.current.has(id))) { seen.current.add(messageId); void act({ action: "read", messageId }).catch(() => seen.current.delete(messageId)); }
  }, [unread, act]);

  if (!data) return <div className="space-y-4">{identity}{rewards.error ? <p role="alert" className={cn(CARD, "text-xs text-rose-700")}>{rewards.error} <button type="button" onClick={() => void rewards.refresh()} className="min-h-9 cursor-pointer font-semibold underline">{t("rwRetry")}</button></p> : <div className="skeleton h-52 rounded-2xl" />}</div>;

  const date = (iso: string) => new Date(iso).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });
  const run = async (action: RewardAction, done?: string) => {
    if (busy) return false;
    setBusy(true);
    try { await act(action); if (done) toast({ variant: "success", title: done }); return true; } catch (error) { toast({ variant: "error", title: t("err"), description: (error as Error).message }); return false; } finally { setBusy(false); }
  };
  const claim = async (reward: RewardsData["rewards"][number]) => {
    if (!window.confirm(t("rwClaimAsk", { n: reward.points, name: reward.name }))) return;
    // A repeat after a lost connection reuses the id, so points are never taken twice.
    if (claimId.current.reward !== reward.id) claimId.current = { reward: reward.id, id: newRequestId() };
    if (await run({ action: "claim", rewardId: reward.id, requestId: claimId.current.id }, t("rwClaimed"))) claimId.current = { reward: "", id: "" };
  };
  const { program } = data;
  const level = me ? program.levels.find((l) => l.id === me.member.levelId) : null;
  const active = me?.vouchers.filter((v) => ["ACTIVE", "HELD"].includes(v.status)) ?? [];
  const past = me?.vouchers.filter((v) => !["ACTIVE", "HELD"].includes(v.status)) ?? [];
  const inviteForm = program.referral && <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void run({ action: "join", referralCode: code.trim() }, t("done")); }}>
    <input dir="ltr" value={code} maxLength={20} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t("rwInviteCode")} aria-label={t("rwInviteCode")} className={INPUT} />{me && <Button type="submit" variant="outline" disabled={busy || !code.trim()} className="h-11">{t("rwUseInvite")}</Button>}</form>;
  const PARTS = { spend: "rwNeedSpend", orders: "rwNeedOrders", points: "rwNeedPoints" } as const;

  return (
    <div className="space-y-4">
      {!program.enabled && <p className={cn(CARD, "text-xs font-semibold text-zinc-700")}>{t("rwOff")}</p>}
      {me && <>
        {me.member.status === "SUSPENDED" && <p role="status" className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{t("rwPaused")}</p>}
        <MembershipCard words={{ points: t("rwPoints"), to: (name) => t("rwNextLevel", { level: name }), top: t("rwTopLevel"), member: t("rwMember"), save: t("rwSaveCard"), hint: t("rwShowCard") }}
          card={{ restaurant: program.restaurant.name, name: me.name ?? t("rwMember"), number: me.member.number, cardToken: me.member.cardToken, points: me.points, level: level ?? null, next: me.nextLevel }} />
        {(me.heldPoints > 0 || me.expiring.length > 0 || !!me.nextLevel) && <div className={cn(CARD, "space-y-1 text-xs text-zinc-700")}>
          {me.nextLevel?.parts.map((p) => <p key={p.kind}>{t(PARTS[p.kind as keyof typeof PARTS], { have: p.kind === "spend" ? money(p.have) : p.have, need: p.kind === "spend" ? money(p.need) : p.need })}</p>)}
          {me.heldPoints > 0 && <p>{t("rwHeld", { n: me.heldPoints })}</p>}{me.expiring.map((e) => <p key={e.at} className="font-semibold text-amber-800">{t("rwExpiring", { n: e.points, date: date(e.at) })}</p>)}</div>}
        {me.messages.length > 0 && <Block title={t("rwMessages")}><ul className="space-y-3">{me.messages.map((m) => <li key={m.id} className="rounded-xl bg-amber-50 p-3 text-xs text-zinc-800">
          {/* eslint-disable-next-line @next/next/no-img-element -- saved designs are served as they are */}
          {m.imageUrl && <img src={sizedImage(m.imageUrl, 960)} alt="" loading="lazy" className="mb-2 w-full rounded-lg" />}
          <p dir="auto" className="rtl:text-right font-bold break-words">{m.subject}{!m.readAt && <span className="ms-2 rounded-full bg-amber-600 px-2 py-0.5 text-[10px] text-white">{t("rwNew")}</span>}</p><p dir="auto" className="rtl:text-right mt-1 break-words whitespace-pre-line">{m.body}</p>
          {m.ctaLabel && m.ctaUrl && <a href={m.ctaUrl} className="mt-1 inline-flex min-h-9 items-center font-bold text-amber-800 underline">{m.ctaLabel}</a>}</li>)}</ul></Block>}
        <Block title={t("rwReady")}>
          {!active.length && !me.coupons.length ? <Quiet>{t("rwNoneReady")}</Quiet> : <ul className="space-y-2">
            {active.map((v) => <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs"><span className="min-w-0 flex-1"><b dir="auto" className="block break-words text-emerald-950">{v.name}</b><span className="text-emerald-900">{benefitWords(t, v.type, v.config, money)}{v.expiresAt && ` · ${t("rwUntil", { date: date(v.expiresAt) })}`}{v.minOrder > 0 && ` · ${t("rwMinOrder", { n: money(v.minOrder) })}`}</span></span>
              {v.status === "HELD" ? <span className="font-semibold text-emerald-900">{t("rwOnOrder")}</span> : <span className="flex items-center gap-2">{v.source === "REWARD" && v.points > 0 && <button type="button" disabled={busy} className="min-h-9 cursor-pointer font-semibold text-zinc-600 underline" onClick={() => window.confirm(t("rwReturnAsk", { n: v.points })) && void run({ action: "return", voucherId: v.id }, t("done"))}>{t("rwReturn")}</button>}
                {onUse && (chosen.voucherIds.includes(v.id) ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-900"><Check className="h-3.5 w-3.5" />{t("rwChosen")}</span> : <Button size="sm" className="h-9" onClick={() => onUse({ voucherId: v.id })}>{t("rwUse")}</Button>)}</span>}</li>)}
            {me.coupons.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-amber-400 p-3 text-xs"><span className="min-w-0"><b dir="ltr" className="block font-mono text-zinc-900 rtl:text-right">{c.code}</b><span className="text-zinc-600">{benefitWords(t, c.type, c.config, money)}{c.endsAt && ` · ${t("rwUntil", { date: date(c.endsAt) })}`}</span></span>{onUse && <Button size="sm" variant="outline" className="h-9" disabled={chosen.couponCode === c.code} onClick={() => onUse({ couponCode: c.code })}>{chosen.couponCode === c.code ? t("rwChosen") : t("rwUse")}</Button>}</li>)}
          </ul>}
        </Block>
      </>}
      {data.me && !me && <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900"><Gift className="h-4 w-4 text-amber-600" />{t("rwJoinTitle")}</h2><p className="mt-1 text-xs text-zinc-700">{t("rwJoinText")}</p>{data.me.points > 0 && <p className="mt-2 text-xs font-bold text-amber-900">{t("rwCost", { n: data.me.points })}</p>}{inviteForm}<Button className="mt-3 h-11 w-full" isLoading={busy} onClick={() => void run({ action: "join", referralCode: code.trim() }, t("done"))}>{t("rwJoin")}</Button></section>}
      {!data.me && identity}

      <Block title={t("rwStore")}>{!data.rewards.length ? <Quiet>{t("rwNoStore")}</Quiet> : <ul className="grid gap-2 sm:grid-cols-2">{data.rewards.map((r) => {
        const short = me ? Math.max(0, r.points - me.points) : 0;
        return <li key={r.id} className={cn("flex flex-col justify-between gap-2 rounded-xl border border-zinc-200 p-3 text-xs", r.problem && "bg-zinc-50")}>
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- owners may link pictures from any host */}
            {r.imageUrl && <img src={sizedImage(r.imageUrl, 640)} alt="" loading="lazy" className="mb-2 h-28 w-full rounded-lg object-cover" />}
            <p dir="auto" className="rtl:text-right font-bold break-words text-zinc-900">{r.name}</p><p className="text-zinc-600">{benefitWords(t, r.type, r.config, money)}{r.minOrder > 0 && ` · ${t("rwMinOrder", { n: money(r.minOrder) })}`}</p>{r.description && <p dir="auto" className="rtl:text-right mt-0.5 break-words text-zinc-500">{r.description}</p>}</div>
          <div className="flex items-center justify-between gap-2"><b className="text-amber-800">{t("rwCost", { n: r.points.toLocaleString() })}</b>
            {me && (r.problem ? <span className="inline-flex items-center gap-1 text-right text-zinc-600"><Lock className="h-3 w-3 shrink-0" />{short > 0 ? t("rwNeedMore", { n: short }) : lang === "en" ? r.problem : t("rwLocked")}</span> : <Button size="sm" className="h-9" disabled={busy || me.member.status !== "ACTIVE" || !program.enabled} onClick={() => void claim(r)}>{t("rwClaim")}</Button>)}</div></li>;
      })}</ul>}</Block>

      {me && <>
        {me.cards.length > 0 && <Block title={t("rwStamps")}><ul className="space-y-5">{me.cards.map((c) => <StampRow key={c.id} card={c} words={words} />)}</ul></Block>}
        {program.referral && <Block title={t("rwInvite")}><p className="text-xs text-zinc-700">{t("rwInviteText", { n: program.referral.points, p: program.referral.percent })}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 p-3 text-xs"><span>{t("rwCode")}: <b dir="ltr" className="font-mono text-base text-zinc-900">{me.member.referralCode}</b></span>
            <Button size="sm" variant="outline" className="h-9" leftIcon={<Copy className="h-3.5 w-3.5" />} onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/delivery/${slug}?ref=${me.member.referralCode}`).then(() => toast({ variant: "success", title: t("rwCopied") }), () => toast({ variant: "error", title: t("err") }))}>{t("rwCopyLink")}</Button></div>
          <p className="mt-2 text-xs text-zinc-500">{t("rwInvited", { n: me.invited.joined, m: me.invited.rewarded })}</p>{!me.history.length && inviteForm}</Block>}
        <Fold title={t("rwHistory")}>{!me.history.length ? <Quiet>{t("rwNothing")}</Quiet> : <ul className="divide-y divide-zinc-100 text-xs">{me.history.map((h) => <li key={h.id} className="flex items-start justify-between gap-3 py-2"><span className="min-w-0"><b className="block text-zinc-900">{t(`rwT_${h.type}` as TextKey)}</b>{lang === "en" && <span className="block break-words text-zinc-500">{h.reason}</span>}<span className="text-[11px] text-zinc-500">{date(h.at)}{h.points > 0 && h.expiresAt && ` · ${t("rwUntil", { date: date(h.expiresAt) })}`}</span></span><b dir="ltr" className={cn("shrink-0 tabular-nums", h.points >= 0 ? "text-emerald-700" : "text-zinc-700")}>{h.points > 0 ? "+" : ""}{h.points}</b></li>)}</ul>}</Fold>
        <Fold title={t("rwUsedBefore")}>{!past.length ? <Quiet>{t("rwNothing")}</Quiet> : <ul className="divide-y divide-zinc-100 text-xs">{past.map((v) => <li key={v.id} className="flex justify-between gap-3 py-2"><span dir="auto" className="min-w-0 break-words text-zinc-900">{v.name}</span><span className="shrink-0 text-zinc-500">{t(v.status === "USED" ? "rwStatusUsed" : v.status === "EXPIRED" ? "rwStatusExpired" : "rwStatusCancelled")} · {date(v.usedAt ?? v.expiresAt ?? v.createdAt)}</span></li>)}</ul>}</Fold>
        <Fold title={t("rwDates")}><Quiet>{t("rwDatesText")}</Quiet><div className="mt-3 space-y-4"><DayPicker label={t("rwBirthday")} value={me.member.birthday} busy={busy} words={words} onSave={(birthday) => void run({ action: "dates", birthday }, t("done"))} /><DayPicker label={t("rwAnniversary")} value={me.member.anniversary} busy={busy} words={words} onSave={(anniversary) => void run({ action: "dates", anniversary }, t("done"))} /></div></Fold>
      </>}
      {data.me && <Block title={t("rwPrefs")}><Quiet>{t("rwPrefsText")}</Quiet><ul className="mt-2 divide-y divide-zinc-100">{(Object.keys(CONSENT_CHANNELS) as ConsentChannel[]).map((channel) => <li key={channel}><label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-xs font-medium text-zinc-800">{t(`rwC_${channel}`)}<input type="checkbox" role="switch" checked={data.me!.consents[channel]} disabled={busy} onChange={(e) => void run({ action: "consent", changes: { [channel]: e.target.checked } })} className="h-5 w-5 shrink-0 accent-amber-600" /></label></li>)}</ul></Block>}
      <HowItWorks data={data} words={words} open={!me} />
      {data.me && identity}
    </div>
  );
}

/** Offers that are running right now, shown above the menu. */
export function HappyHourNote({ data, words, channel }: { data: RewardsData | null; words: OfferWords; channel: string }) {
  const { t, money } = words;
  const running = data?.happyHours.filter((h) => !h.channels.length || h.channels.includes(channel)) ?? [];
  if (!running.length) return null;
  return <div className="space-y-2">{running.map((h) => <p key={h.id} className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">{t("rwHappyNow", { name: h.name })} · {benefitWords(t, h.type, h.config, money)}{h.selected && ` ${t("rwSelected")}`}{h.until && ` · ${t("rwHappyTime", { time: h.until })}`}</p>)}</div>;
}
