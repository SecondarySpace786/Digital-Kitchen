"use client";

import React, { useId, useRef, useState } from "react";
import type { CountryCode } from "libphonenumber-js";
import { CreditCard, Truck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InternationalPhoneInput, normalizePhoneToE164 } from "@/components/ui/InternationalPhoneInput";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { useToast } from "@/components/ui/ToastProvider";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { EARLIER_ARRIVED, nextSending, NOT_SENDING, type EarlierOrder, type OrderedItem, type Sending } from "@/lib/cx/unconfirmed-send";
import { newRequestId } from "@/features/guest/parts";
import { OfferPicker, OfferRows } from "@/features/rewards/OfferPicker";
import { isOfferChange, type OfferChoiceState } from "@/features/rewards/useOffers";
import type { Rewards } from "@/features/rewards/useRewards";
import type { Point } from "@/lib/delivery/geo";
import { resolveEmail } from "@/lib/email-address";
import { hasText } from "@/lib/cx/i18n";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { SavedAddress, slotsFor } from "@/services/delivery/checkout.service";
import type { getPublicDeliveryMenu } from "@/services/public-delivery.service";
import type { GuestLanguage } from "./language";
import { PinField } from "./PinField";
import { useCartQuote } from "./useCartQuote";
import { useDraft } from "./useDraft";

type Menu = Awaited<ReturnType<typeof getPublicDeliveryMenu>>;
export interface CheckoutLine { menuItemId: string; quantity: number; variantId: string | null; modifierIds: string[]; notes: string }
/** The name is null until the customer types one; until then the confirmed name is offered. */
interface Draft { name: string | null; phone: string; country: CountryCode; email: string; houseNumber: string; street: string; area: string; city: string; landmark: string; instructions: string; point: Point | null; payment: "CASH" | "CARD"; scheduledFor: string | null }

const BLANK: Draft = { name: null, phone: "", country: "PK", email: "", houseNumber: "", street: "", area: "", city: "", landmark: "", instructions: "", point: null, payment: "CASH", scheduledFor: null };
const INPUT = "h-11 w-full min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-amber-500";

function Text({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="min-w-0 space-y-1"><label htmlFor={id} className="block text-[11px] font-semibold text-zinc-600">{label}</label><input id={id} {...input} className={INPUT} /></div>;
}

export function CheckoutForm({ language, menu, live, cart, rewards, offers, verified, knownName, identity, onPlaced, onEarlier }: {
  language: GuestLanguage; menu: Menu; live: NonNullable<Menu["deliverySettings"]["live"]>; cart: CheckoutLine[]; rewards: Rewards; offers: OfferChoiceState; verified: boolean; knownName: string; identity: React.ReactNode; onEarlier: (items: OrderedItem[]) => void; onPlaced: (order: { orderId: string; orderNumber: string; trackingPath: string }) => void;
}) {
  const { t, lang, clock } = language;
  const { restaurant, deliverySettings } = menu;
  const { slug, currency } = restaurant;
  const { toast } = useToast();
  const [form, setForm, clearForm] = useDraft<Draft>(`delivery-form:${slug}`, BLANK);
  const [sent, setSent] = useDraft<Sending>(`delivery-request:${slug}`, NOT_SENDING);
  const [saveAs, setSaveAs] = useState("");
  const [problem, setProblem] = useState<{ where: "phone" | "pin" | "form"; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  // Set at once, so a second tap before the button is redrawn does nothing.
  const locked = useRef(false);
  const { data: saved, refresh: reloadSaved } = useFetched<{ addresses: SavedAddress[] }>(verified ? `/api/public/r/${slug}/delivery/addresses` : null, []);
  const { data: times } = useFetched<Awaited<ReturnType<typeof slotsFor>>>(live.scheduling ? `/api/public/r/${slug}/delivery/quote` : null, TOPICS.publicMenu);
  const cardPossible = deliverySettings.onlinePaymentConfigured;
  const payment = form.payment === "CARD" && !cardPossible ? "CASH" : form.payment === "CASH" && !live.cash && cardPossible ? "CARD" : form.payment;
  const slots = times?.days.flatMap((d) => d.slots) ?? [];
  // A time that has passed while the page was open drops out by itself.
  const scheduledFor = slots.some((s) => s.from === form.scheduledFor && !s.full) ? form.scheduledFor : null;
  const [later, setLater] = useState(!!form.scheduledFor);
  const { bill, error, waiting, retry, offers: offerState } = useCartQuote(slug, { items: cart, choice: offers.choice, area: form.area, point: form.point, scheduledFor, payment }, rewards.data);
  const set = (change: Partial<Draft>) => { setProblem(null); setForm((now) => ({ ...now, ...change })); };
  const field = (key: "name" | "houseNumber" | "street" | "area" | "city" | "landmark" | "instructions") => ({ value: form[key] ?? knownName, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.target.value }) });
  const money = (v: number) => formatCurrency(v, currency);
  const words = { t, lang, money };
  const placed = !!form.point || form.area.trim().length > 1;
  const problems = !bill || !placed ? [] : lang === "en" ? bill.problems : [...bill.codes.map((c) => (hasText(`dvNo${c}`) ? t(`dvNo${c}` as "dvNoOUTSIDE", { min: money(bill.minOrder) }) : t("dvNoOTHER"))), ...(bill.problems.length > bill.codes.length ? [t("dvNoOTHER")] : [])];

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!bill || locked.current) return;
    const phone = normalizePhoneToE164(form.phone, form.country);
    if (!phone) return setProblem({ where: "phone", text: t("dvBadPhone") });
    if (live.requirePin && !form.point) return setProblem({ where: "pin", text: t("dvPinNeeded") });
    if (!live.guestCheckout && !verified) return setProblem({ where: "form", text: t("dvVerifyFirst") });
    // The same cart keeps its number until the server has answered, even after a reload, so it is never ordered twice.
    const next = nextSending(sent, JSON.stringify([cart, offers.choice, scheduledFor]), newRequestId);
    setSent(next);
    locked.current = true;
    setSending(true);
    setProblem(null);
    const address = { houseNumber: form.houseNumber.trim(), street: form.street.trim(), area: form.area.trim(), city: form.city.trim(), landmark: form.landmark.trim() };
    try {
      const answer = await fetch(`/api/public/r/${slug}/delivery`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...address, customerName: (form.name ?? knownName).trim(), customerPhone: phone, customerEmail: resolveEmail(form.email), deliveryInstructions: form.instructions.trim(), point: form.point, scheduledFor, paymentMethod: payment, ...offers.choice, expectedDiscount: bill.discount, expectedTotal: bill.totalAmount, requestId: next.id, unconfirmedIds: next.earlier, items: cart }),
      });
      const body = await answer.json();
      if (!answer.ok) {
        if (isOfferChange(body?.error?.details) || body?.error?.code === "PRICE_CHANGED") {
          setProblem({ where: "form", text: t("dvPriceChanged") });
          await rewards.refresh();
        } else if (body?.error?.code === EARLIER_ARRIVED) {
          const earlier = body.error.details as EarlierOrder;
          setSent(NOT_SENDING);
          setProblem({ where: "form", text: t("earlierArrived", { n: earlier.orderNumber }) });
          onEarlier(earlier.items);
          return;
        } else setProblem({ where: "form", text: body?.error?.message ?? t("dvNoNet") });
        retry();
        return;
      }
      setSent(NOT_SENDING);
      if (verified && saveAs) await call(`/api/public/r/${slug}/delivery/addresses`, "POST", { ...address, label: saveAs, instructions: form.instructions.trim(), point: form.point }).then(reloadSaved, () => {});
      if (payment === "CARD") {
        const checkout = await call<{ checkoutUrl?: string }>("/api/payments/checkout", "POST", { orderId: body.orderId }).catch(() => null);
        if (checkout?.checkoutUrl) { onPlaced(body); window.location.href = checkout.checkoutUrl; return; }
        toast({ variant: "warning", title: t("dvPayLater") });
      }
      clearForm({ ...form, scheduledFor: null });
      onPlaced(body);
    } catch {
      setProblem({ where: "form", text: t("dvNoNet") });
    } finally {
      locked.current = false;
      setSending(false);
    }
  };
  const choice = "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-start font-semibold";
  const tone = (on: boolean) => (on ? "border-amber-600 bg-amber-50 text-amber-950" : "border-zinc-200 bg-white text-zinc-700");

  return (
    <>
      {rewards.data && <OfferPicker words={words} rewards={rewards.data} choice={offers.choice} onChange={offers.setChoice} state={offerState} />}
      {identity}
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        {!!saved?.addresses.length && <div className="space-y-1.5"><p className="font-bold text-zinc-900">{t("dvSaved")}</p><div className="flex flex-wrap gap-1.5">{saved.addresses.map((a) => <span key={a.id} className="inline-flex max-w-full items-center rounded-xl border border-zinc-200 bg-white"><button type="button" onClick={() => set({ houseNumber: a.houseNumber, street: a.street, area: a.area, city: a.city, landmark: a.landmark, instructions: a.instructions, point: a.point })} className="min-h-10 min-w-0 cursor-pointer truncate px-3 text-start"><b>{a.label}</b> · {a.houseNumber}, {a.street}</button><button type="button" aria-label={`${t("remove")}: ${a.label}`} onClick={() => void call(`/api/public/r/${slug}/delivery/addresses?id=${a.id}`, "DELETE").then(reloadSaved, (e) => toast({ variant: "error", title: messageOf(e) }))} className="min-h-10 cursor-pointer px-2.5 text-zinc-500">×</button></span>)}</div></div>}
        <fieldset className="space-y-2.5"><legend className="font-bold text-zinc-900">{t("dvContact")}</legend>
          <Text label={t("dvName")} required minLength={2} maxLength={80} autoComplete="name" {...field("name")} />
          <div className="space-y-1"><span className="block text-[11px] font-semibold text-zinc-600">{t("dvPhone")}</span><div dir="ltr"><InternationalPhoneInput value={form.phone} onChange={(phone) => set({ phone })} country={form.country} onCountryChange={(country) => set({ country })} defaultCountry="PK" placeholder="0340 1234567" required hasError={problem?.where === "phone"} /></div>{problem?.where === "phone" && <p role="alert" className="font-semibold text-rose-700">{problem.text}</p>}</div>
          <SmartEmailInput value={form.email} onChange={(email) => set({ email })} placeholder={t("dvEmail")} className="h-11" /></fieldset>
        <fieldset className="space-y-2.5"><legend className="font-bold text-zinc-900">{t("dvAddress")}</legend>
          <div className="grid grid-cols-2 gap-2"><Text label={t("dvHouse")} required maxLength={60} {...field("houseNumber")} /><Text label={t("dvStreet")} required maxLength={100} {...field("street")} /><Text label={t("dvArea")} required minLength={2} maxLength={100} list={live.areas.length ? "delivery-areas" : undefined} {...field("area")} /><Text label={t("dvCity")} required minLength={2} maxLength={80} {...field("city")} /></div>
          {live.areas.length > 0 && <datalist id="delivery-areas">{live.areas.map((a) => <option key={a} value={a} />)}</datalist>}
          <Text label={t("dvLandmark")} maxLength={160} {...field("landmark")} /><Text label={t("dvNote")} maxLength={300} {...field("instructions")} /></fieldset>
        <PinField language={language} slug={slug} live={live} value={form.point} onChange={(point) => set({ point })} onPlace={(p) => set({ ...(p.area && !form.area ? { area: p.area } : {}), ...(p.city && !form.city ? { city: p.city } : {}) })} problem={problem?.where === "pin" ? problem.text : undefined} />
        {verified && <label className="flex flex-wrap items-center gap-2 text-zinc-700">{t("dvSaveAs")}<select value={saveAs} onChange={(e) => setSaveAs(e.target.value)} className="h-10 rounded-xl border border-zinc-200 bg-white px-2 text-zinc-900"><option value="">{t("dvSaveOff")}</option><option value="Home">{t("dvHome")}</option><option value="Work">{t("dvWork")}</option></select></label>}
        {live.scheduling && <fieldset className="space-y-2"><legend className="font-bold text-zinc-900">{t("dvWhen")}</legend><div className="grid grid-cols-2 gap-2"><button type="button" aria-pressed={!later} onClick={() => { setLater(false); set({ scheduledFor: null }); }} className={cn(choice, tone(!later))}>{t("dvNow")}</button><button type="button" aria-pressed={later} onClick={() => setLater(true)} className={cn(choice, tone(later))}>{t("dvLater")}</button></div>
          {later && (slots.some((s) => !s.full) ? <select required aria-label={t("dvLater")} value={scheduledFor ?? ""} onChange={(e) => set({ scheduledFor: e.target.value || null })} className={INPUT}><option value="">{t("dvLater")}</option>{times!.days.map((d) => <optgroup key={d.day} label={new Intl.DateTimeFormat(lang === "ur" ? "ur-PK" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: times!.timezone }).format(new Date(d.day))}>{d.slots.map((s) => { const time = `${clock(s.from)} – ${clock(s.to)}`; return <option key={s.from} value={s.from} disabled={s.full}>{s.full ? t("dvSlotFull", { time }) : time}</option>; })}</optgroup>)}</select> : <p className="text-zinc-600">{t("dvNoSlots")}</p>)}</fieldset>}
        <fieldset className="space-y-2"><legend className="font-bold text-zinc-900">{t("dvPay")}</legend><div className="grid grid-cols-2 gap-2">{live.cash && <button type="button" aria-pressed={payment === "CASH"} onClick={() => set({ payment: "CASH" })} className={cn(choice, tone(payment === "CASH"))}><Truck className="h-4 w-4 shrink-0" />{t("dvCash")}</button>}{cardPossible && <button type="button" aria-pressed={payment === "CARD"} onClick={() => set({ payment: "CARD" })} className={cn(choice, tone(payment === "CARD"))}><CreditCard className="h-4 w-4 shrink-0" />{t("dvCard")}</button>}</div></fieldset>

        <div aria-live="polite" aria-busy={waiting} className={cn("space-y-1.5 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 text-zinc-600 transition-opacity", waiting && "opacity-60")}>
          {bill && <><p className="flex justify-between"><span>{t("dvFood")}</span><span>{money(bill.subtotal)}</span></p><OfferRows words={words} state={offerState} />{bill.taxAmount > 0 && <p className="flex justify-between"><span>{t("dvTax")} ({restaurant.taxRate}%)</span><span>{money(bill.taxAmount)}</span></p>}
            <p className="flex justify-between gap-3"><span>{t("dvFee")}{bill.distanceKm !== null && <span className="text-[11px] text-zinc-500"> · {t(bill.distanceEstimated ? "dvAbout" : "dvKm", { km: bill.distanceKm })}</span>}</span><span>{!placed ? "–" : bill.deliveryFee < bill.originalFee ? <><s className="text-zinc-400">{money(bill.originalFee)}</s> <b className="text-emerald-700">{bill.deliveryFee ? money(bill.deliveryFee) : t("dvFree")}</b></> : bill.deliveryFee ? money(bill.deliveryFee) : t("dvFree")}</span></p>
            <p className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-extrabold text-zinc-900"><span>{t("dvTotal")}</span><span>{money(bill.totalAmount)}</span></p>
            {!placed ? <p>{t("dvFillIn")}</p> : !scheduledFor && !problems.length && <p>{t("dvArrives", bill.minutes)}</p>}</>}
          {!waiting && problems.map((p) => <p key={p} role="alert" className="font-semibold text-rose-700">{p}</p>)}
          {error && <p role="alert" className="font-semibold text-rose-700">{error} <button type="button" onClick={retry} className="min-h-9 cursor-pointer underline">{t("rwRetry")}</button></p>}
        </div>
        {problem?.where === "form" && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 font-semibold text-rose-800">{problem.text}</p>}
        <Button type="submit" size="lg" variant="secondary" className="w-full" isLoading={sending} disabled={!bill || waiting || !!error || (placed && !bill.ok) || bill.benefitProblems.length > 0 || (later && !scheduledFor)}>{t("dvOrder")}{bill && ` · ${money(bill.totalAmount)}`}</Button>
      </form>
    </>
  );
}
