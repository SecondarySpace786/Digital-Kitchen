"use client";

import { useCallback, useEffect, useState } from "react";
import type { CxLanguage, Translate } from "@/lib/cx/i18n";
import type { Channel } from "@/lib/loyalty/program";
import type { Quote } from "@/services/loyalty/customer-rewards.service";
import { isMember, rewardsApi, type Rewards } from "./useRewards";

export interface OfferChoice { couponCode: string; voucherIds: string[]; points: number }
export const NO_OFFERS: OfferChoice = { couponCode: "", voucherIds: [], points: 0 };

/** The offers picked for the cart. Rewards that were used elsewhere, or belong to someone else, drop out. */
export function useOfferChoice(rewards: Rewards) {
  const [picked, setChoice] = useState(NO_OFFERS);
  const me = rewards.data && isMember(rewards.data.me) ? rewards.data.me : null;
  const choice: OfferChoice = {
    couponCode: picked.couponCode,
    voucherIds: picked.voucherIds.filter((id) => me?.vouchers.some((v) => v.id === id && v.status === "ACTIVE")),
    points: me ? Math.min(picked.points, me.points) : 0,
  };
  return {
    choice, setChoice, clear: () => setChoice(NO_OFFERS),
    use: ({ voucherId, couponCode }: { voucherId?: string; couponCode?: string }) =>
      setChoice({ ...choice, ...(couponCode ? { couponCode } : {}), ...(voucherId ? { voucherIds: [...new Set([...choice.voucherIds, voucherId])] } : {}) }),
  };
}
export type OfferChoiceState = ReturnType<typeof useOfferChoice>;

/** True when an order was refused because the price shown no longer holds. */
export const isOfferChange = (details: unknown) => (details as { code?: string } | null | undefined)?.code === "BENEFIT_CHANGED";

export interface QuoteItem { menuItemId?: string | null; comboDealId?: string | null; quantity: number; variantId?: string | null; modifierIds: string[] }

/** The server's price for a cart with the chosen offers. `waiting` is true until it matches what is on screen. */
export function useOfferQuote(slug: string, words: { t: Translate; lang: CxLanguage }, input: { on: boolean; channel: Channel; items: QuoteItem[]; deliveryFee?: number; choice: OfferChoice; version: unknown }) {
  const { t, lang } = words;
  // A new version means an offer or a balance changed, so the same cart is priced again.
  const { version } = input;
  const items = input.items.map((i) => ({ menuItemId: i.menuItemId ?? undefined, comboDealId: i.comboDealId ?? undefined, quantity: i.quantity, variantId: i.variantId ?? undefined, modifierIds: i.modifierIds }));
  const key = input.on && items.length ? JSON.stringify({ channel: input.channel, items, deliveryFee: input.deliveryFee ?? 0, ...input.choice }) : "";
  const [state, setState] = useState<{ key: string; quote: Quote | null; error: string }>({ key: "", quote: null, error: "" });

  const load = useCallback(async (isCurrent: () => boolean) => {
    try {
      const quote = await rewardsApi<Quote>(slug, { t, lang }, "PUT", JSON.parse(key));
      if (isCurrent()) setState({ key, quote, error: "" });
    } catch (error) {
      if (isCurrent()) setState({ key, quote: null, error: (error as Error).message });
    }
  }, [key, lang, slug, t]);

  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = setTimeout(() => void load(() => current), 250);
    return () => { current = false; clearTimeout(timer); };
  }, [key, load, version]);

  const fresh = !!key && state.key === key;
  return { quote: key ? state.quote : null, error: fresh ? state.error : "", waiting: !!key && !fresh, retry: () => void load(() => true) };
}
export type OfferQuote = ReturnType<typeof useOfferQuote>;
