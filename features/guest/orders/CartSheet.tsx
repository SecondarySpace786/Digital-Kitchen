"use client";

import React, { useState } from "react";
import { Clock, Gift, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { useToast } from "@/components/ui/ToastProvider";
import { billTotals } from "@/lib/bill-totals";
import { formatAllergyKitchenNote } from "@/lib/cx/allergens";
import type { CartEntry } from "@/lib/cx/cart";
import type { TextKey } from "@/lib/cx/i18n";
import { buildDishRecommendations } from "@/lib/cx/recommendations";
import { EARLIER_ARRIVED, type EarlierOrder } from "@/lib/cx/unconfirmed-send";
import { resolveEmail } from "@/lib/email-address";
import { sumMoney } from "@/lib/finance/money";
import { lineTotal } from "@/lib/pos/totals";
import { cn } from "@/lib/utils";
import { GuestApiError, useGuest, type GuestDish } from "../guest-context";
import { DishStrip } from "../menu/DishCard";
import { Empty, FIELD, Row, Stepper } from "../parts";
import { Sheet } from "../Sheet";
import type { Loyalty } from "../service/RewardsPanel";
import { OfferPicker, OfferRows } from "@/features/rewards/OfferPicker";
import { isOfferChange, useOfferQuote, type OfferChoiceState, type OfferQuote, type QuoteItem } from "@/features/rewards/useOffers";
import type { Rewards } from "@/features/rewards/useRewards";
import { useSendId, type Cart } from "../useCart";
import type { GroupCartLine, GroupState } from "../useGroup";

/** Prices the cart with its offers and tells the guest when an offer changed before the order went out. */
function useTableOffers(rewards: Rewards, offers: OfferChoiceState, items: QuoteItem[]) {
  const { t, lang, slug } = useGuest();
  const { toast } = useToast();
  const state = useOfferQuote(slug, { t, lang }, { on: !!rewards.data, channel: "DINE_IN", items, choice: offers.choice, version: rewards.data });
  return {
    state,
    fields: { ...offers.choice, ...(state.quote ? { expectedDiscount: state.quote.discount } : {}) },
    /** Runs the sending step. An outdated price is shown again instead of as a failure. */
    guard: async (send: () => Promise<void>) => {
      try {
        await send();
      } catch (error) {
        if (!(error instanceof GuestApiError) || !isOfferChange(error.details)) throw error;
        toast({ variant: "warning", title: lang === "en" ? error.message : t("offersChanged") });
        state.retry();
        await rewards.refresh();
      }
    },
  };
}

function Totals({ subtotal: dishes, discount: legacyDiscount = 0, dishIds, offer }: { subtotal: number; discount?: number; dishIds: (string | undefined)[]; offer?: OfferQuote }) {
  const guest = useGuest();
  const { t, money, data } = guest;
  const subtotal = offer?.quote?.subtotal ?? dishes;
  const discount = offer?.quote?.discount ?? legacyDiscount;
  const { taxRate, serviceChargeRate } = data.restaurant;
  const { taxAmount, serviceCharge, totalAmount } = billTotals(subtotal, discount, taxRate, serviceChargeRate);
  const longest = Math.max(0, ...data.items.filter((d) => dishIds.includes(d.id)).map((d) => d.prepTimeMinutes));
  return (
    <div aria-busy={offer?.waiting} className={cn("mt-4 space-y-1.5 rounded-xl bg-zinc-50 p-3 transition-opacity", offer?.waiting && "opacity-60")}>
      <Row label={t("subtotal")} value={money(subtotal)} />
      {offer?.quote ? <OfferRows words={guest} state={offer} /> : discount > 0 && <Row label={t("discount")} value={`-${money(discount)}`} className="text-emerald-700" />}
      {taxAmount > 0 && <Row label={t("tax", { n: taxRate })} value={money(taxAmount)} />}
      {serviceCharge > 0 && <Row label={t("serviceCharge", { n: serviceChargeRate })} value={money(serviceCharge)} />}
      <Row strong label={t("total")} value={money(totalAmount)} className="border-t border-zinc-200 pt-1.5" />
      {longest > 0 && <Row label={<span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{t("prepTime")}</span>} value={t("minutes", { n: longest })} />}
      <p className="text-[11px] text-zinc-500">{offer?.waiting ? t("offersChecking") : t("priceFinal")}</p>
    </div>
  );
}

function Line({ name, details, note, amount, faded, children }: { name: string; details: string[]; note?: string; amount: string; faded?: boolean; children?: React.ReactNode }) {
  const { t } = useGuest();
  return (
    <li className={cn("flex items-start justify-between gap-3 py-3", faded && "opacity-60")}>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold text-zinc-900">{name}</p>
        {details.filter(Boolean).map((detail) => <p key={detail} className="break-words text-[11px] text-zinc-500">{detail}</p>)}
        {note && <p className="break-words text-[11px] text-amber-700">{t("note")}: {note}</p>}
        <p className="mt-0.5 text-xs font-medium text-zinc-700">{amount}</p>
      </div>
      {children && <div className="flex shrink-0 flex-col items-end gap-1">{children}</div>}
    </li>
  );
}

const ICON = "rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 cursor-pointer";

interface Shared {
  name: string;
  setName: (name: string) => void;
  onClose: () => void;
  onOrdered: (orderNumber: string) => Promise<void>;
  rewards: Rewards;
  offers: OfferChoiceState;
  onOpen: (dish: GuestDish) => void;
  onAdd: (dish: GuestDish) => void;
}

export function CartSheet({ cart, loyalty, rewards, offers, onEdit, name, setName, onClose, onOrdered, onOpen, onAdd }: Shared & { cart: Cart; loyalty: Loyalty | null; onEdit: (entry: CartEntry) => void }) {
  const guest = useGuest();
  const { t, money, api, attempt, data, diet } = guest;
  const { toast } = useToast();
  const send = useSendId("order");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [redeem, setRedeem] = useState(false);
  const [busy, setBusy] = useState(false);

  const signedIn = data.identity?.linked;
  const discount = redeem && loyalty?.canRedeem ? Math.round(cart.subtotal * loyalty.rewardDiscountPercent) / 100 : 0;
  const unavailable = cart.lines.filter((line) => !line.available).map((line) => line.name);
  const { state, fields, guard } = useTableOffers(rewards, offers, unavailable.length ? [] : cart.entries);
  const problems = !!state.quote?.problems.length;
  const allergy = formatAllergyKitchenNote(diet.allergens);
  const suggestions = data.cx.recommendationsEnabled ? buildDishRecommendations(data.items, cart.entries.flatMap((e) => e.menuItemId ?? []), { prefs: diet, maxPerGroup: 5 }).slice(0, 2) : [];

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const body = {
      items: cart.entries.map(({ menuItemId, comboDealId, quantity, variantId, modifierIds, notes: note }) => ({ menuItemId, comboDealId, quantity, variantId, modifierIds, notes: note })),
      guestName: name.trim(), guestEmail: signedIn ? "" : resolveEmail(email), guestPhone: signedIn ? "" : phone.trim(),
      notes: [allergy, notes.trim()].filter(Boolean).join(" · ").slice(0, 300), redeemReward: discount > 0,
    };
    await attempt(() => guard(async () => {
      const { order } = await api<{ order: { orderNumber: string } }>("/orders", "POST", { ...body, ...fields, ...send.begin(body) }).catch((error) => {
        if (!(error instanceof GuestApiError) || error.code !== EARLIER_ARRIVED) throw error;
        const earlier = error.details as EarlierOrder;
        send.clear();
        cart.remove(earlier.items);
        throw new GuestApiError(t("earlierArrived", { n: earlier.orderNumber }), EARLIER_ARRIVED);
      });
      send.clear();
      cart.clear();
      offers.clear();
      toast({ variant: "success", title: t("orderPlaced", { n: order.orderNumber }), description: t("orderPlacedText") });
      await onOrdered(order.orderNumber);
    }));
    setBusy(false);
  };

  return (
    <Sheet title={t("cartTitle")} eyebrow={t("table", { n: data.table.tableNumber })} onClose={onClose}>
      {cart.removed && (
        <div role="status" className="motion-enter mb-1 flex items-center justify-between gap-2 rounded-xl bg-zinc-900 px-3 py-2 text-xs text-white">
          <span>{t("removed", { name: data.items.find((d) => d.id === cart.removed?.menuItemId)?.name ?? data.combos.find((c) => c.id === cart.removed?.comboDealId)?.name ?? "" })}</span>
          <button type="button" onClick={cart.undo} className="rounded-lg px-2 py-1 font-bold text-amber-400 cursor-pointer">{t("undo")}</button>
        </div>
      )}
      {!cart.lines.length ? <Empty title={t("cartEmpty")} /> : (
        <form onSubmit={(event) => void submit(event)}>
          <ul className="divide-y divide-zinc-100">
            {cart.lines.map((line) => (
              <Line key={line.entry.key} name={line.name} details={[line.options.join(", "), ...(line.available ? [] : [t("soldOut")])]} note={line.entry.notes} amount={money(lineTotal(line.unitPrice, line.entry.quantity))} faded={!line.available}>
                <Stepper value={line.entry.quantity} onChange={(quantity) => cart.setQuantity(line.entry, quantity)} />
                <span className="flex">
                  {line.entry.menuItemId && <button type="button" aria-label={`${t("edit")}: ${line.name}`} onClick={() => onEdit(line.entry)} className={ICON}><Pencil className="h-4 w-4" /></button>}
                  <button type="button" aria-label={`${t("remove")}: ${line.name}`} onClick={() => cart.setQuantity(line.entry, 0)} className={ICON}><Trash2 className="h-4 w-4" /></button>
                </span>
              </Line>
            ))}
          </ul>
          {suggestions.map((group) => <div key={group.key} className="mt-3"><DishStrip title={t(`rec_${group.key}` as TextKey)} dishes={group.items} onOpen={onOpen} onAdd={onAdd} /></div>)}

          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-zinc-200 pt-4 sm:grid-cols-2">
            <input required maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder={t("yourName")} aria-label={t("yourName")} className={cn(FIELD, "sm:col-span-2")} />
            {signedIn ? <p className="text-xs text-emerald-800 sm:col-span-2">{t("signedInAs", { email: data.identity!.contact })}</p> : (
              <>
                <input type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder={t("phoneOptional")} aria-label={t("phoneOptional")} className={FIELD} />
                <SmartEmailInput value={email} onChange={setEmail} placeholder={t("emailOptional")} />
              </>
            )}
            <input value={notes} maxLength={200} onChange={(event) => setNotes(event.target.value)} placeholder={t("orderNotes")} aria-label={t("orderNotes")} className={cn(FIELD, "sm:col-span-2")} />
          </div>
          {diet.allergens.length > 0 && <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">{t("allergyNote", { names: diet.allergens.join(", ") })}</p>}
          {loyalty?.canRedeem && (
            <label className="mt-2 flex cursor-pointer items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900">
              <span className="flex items-center gap-1.5"><Gift className="h-3.5 w-3.5 text-emerald-600" />{t("redeem", { n: loyalty.rewardThreshold, p: loyalty.rewardDiscountPercent })}</span>
              <input type="checkbox" checked={redeem} onChange={(event) => setRedeem(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
            </label>
          )}
          {rewards.data && <div className="mt-3"><OfferPicker words={guest} rewards={rewards.data} choice={offers.choice} onChange={offers.setChoice} state={state} /></div>}
          <Totals subtotal={cart.subtotal} discount={discount} dishIds={cart.entries.map((e) => e.menuItemId)} offer={state} />
          {unavailable.length > 0 && <p role="alert" className="mt-3 text-xs font-semibold text-rose-700">{t("someUnavailable", { names: unavailable.join(", ") })}</p>}
          <Button type="submit" size="lg" className="mt-4 w-full" isLoading={busy} disabled={unavailable.length > 0 || state.waiting || problems}>{t("placeOrder")}</Button>
          <p className="mt-2 text-center text-[11px] text-zinc-500">{t("orderAsGuest")}</p>
        </form>
      )}
    </Sheet>
  );
}

/** The table's shared cart. Each person changes their own lines; the organizer can send all of them. */
export function GroupCartSheet({ state, rewards, offers, onClose, onOrdered }: Pick<Shared, "onClose" | "onOrdered" | "rewards" | "offers"> & { state: GroupState }) {
  const guest = useGuest();
  const { t, money, attempt, data, diet } = guest;
  const { toast } = useToast();
  const send = useSendId("group");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState("");
  const { group, act } = state;
  const cart = group?.cart ?? [];
  const mine = cart.filter((line) => line.participantId === group?.me?.id);
  const sendable = (lines: GroupCartLine[]) => (lines.some((line) => line.problem) ? [] : lines);
  // Everyone's items and only mine can earn different offers, so both are priced.
  const forAll = useTableOffers(rewards, offers, group?.me?.isOrganizer ? sendable(cart) : []);
  const forMine = useTableOffers(rewards, offers, sendable(mine));
  if (!group?.me) return null;
  const { me, participants } = group;
  const shown = me.isOrganizer ? forAll : forMine;
  const nameOf = (id: string) => (id === me.id ? t("you") : (participants.find((p) => p.id === id)?.name ?? "?"));
  const totalOf = (lines: GroupCartLine[]) => sumMoney(lines.map((line) => lineTotal(line.unitPrice, line.quantity)));

  const submit = async (scope: "MINE" | "ALL") => {
    setBusy(scope);
    const lines = scope === "MINE" ? mine : cart;
    const note = [formatAllergyKitchenNote(diet.allergens), notes.trim()].filter(Boolean).join(" · ").slice(0, 300);
    const { guard, fields } = scope === "MINE" ? forMine : forAll;
    await attempt(() => guard(async () => {
      const requestId = send.idFor([scope, note, lines.map((line) => [line.id, line.quantity])]);
      const { result } = await act<{ result: { order: { orderNumber: string } } }>({ action: "submit", scope, requestId, notes: note, ...fields });
      send.clear();
      offers.clear();
      toast({ variant: "success", title: t("orderPlaced", { n: result.order.orderNumber }), description: t("orderPlacedText") });
      await onOrdered(result.order.orderNumber);
    }));
    setBusy("");
  };
  const change = (line: GroupCartLine, quantity: number) => void attempt(() => act({ action: "update", itemId: line.id, quantity }));

  return (
    <Sheet title={t("groupCart")} eyebrow={t("table", { n: data.table.tableNumber })} onClose={onClose}>
      {!cart.length && <Empty title={t("cartEmpty")} />}
      {participants.filter((p) => cart.some((line) => line.participantId === p.id)).map((person) => {
        const lines = cart.filter((line) => line.participantId === person.id);
        return (
          <section key={person.id} className="mt-2 first:mt-0">
            <Row strong label={person.id === me.id ? `${person.name} (${t("you")})` : person.name} value={money(totalOf(lines))} className="rounded-xl bg-zinc-50 px-3 py-2" />
            <ul className="divide-y divide-zinc-100 px-1">
              {lines.map((line) => (
                <Line
                  key={line.id}
                  name={line.isShared || person.id === me.id ? line.name : `${line.quantity}× ${line.name}`}
                  details={[line.options.join(", "), ...(line.isShared ? [`${t("shared")}: ${line.sharedWith.length ? line.sharedWith.map(nameOf).join(", ") : t("shareEveryone")}`] : []), ...(line.problem ? [t("soldOut")] : [])]}
                  note={line.notes}
                  amount={money(lineTotal(line.unitPrice, line.quantity))}
                  faded={!!line.problem}
                >
                  {person.id === me.id && (
                    <>
                      <Stepper value={line.quantity} onChange={(quantity) => change(line, quantity)} />
                      <button type="button" aria-label={`${t("remove")}: ${line.name}`} onClick={() => change(line, 0)} className={ICON}><Trash2 className="h-4 w-4" /></button>
                    </>
                  )}
                </Line>
              ))}
            </ul>
          </section>
        );
      })}
      {cart.length > 0 && (
        <>
          <input value={notes} maxLength={200} onChange={(event) => setNotes(event.target.value)} placeholder={t("orderNotes")} aria-label={t("orderNotes")} className={cn(FIELD, "mt-3")} />
          {rewards.data && <div className="mt-3"><OfferPicker words={guest} rewards={rewards.data} choice={offers.choice} onChange={offers.setChoice} state={shown.state} /></div>}
          <Totals subtotal={totalOf(me.isOrganizer ? cart : mine)} dishIds={cart.map((line) => line.menuItemId ?? undefined)} offer={shown.state} />
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {me.isOrganizer && <Button size="lg" className="flex-1" isLoading={busy === "ALL"} disabled={!!busy || forAll.state.waiting} onClick={() => void submit("ALL")}>{t("sendAll")}</Button>}
            <Button size="lg" className="flex-1" variant={me.isOrganizer ? "outline" : "primary"} isLoading={busy === "MINE"} disabled={!!busy || !mine.length || forMine.state.waiting} onClick={() => void submit("MINE")}>{t("sendMine")} · {money(forMine.state.quote ? sumMoney([forMine.state.quote.subtotal, -forMine.state.quote.discount]) : totalOf(mine))}</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
