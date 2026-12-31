"use client";

import { useCallback, useEffect, useState } from "react";
import { call, messageOf } from "@/features/complaints/request";
import type { Quote } from "@/services/loyalty/customer-rewards.service";
import type { OfferChoice, OfferQuote, QuoteItem } from "@/features/rewards/useOffers";
import type { Point } from "@/lib/delivery/geo";
import type { CartQuote } from "@/services/delivery/checkout.service";

interface Input { items: QuoteItem[]; choice: OfferChoice; area: string; point: Point | null; scheduledFor: string | null; payment: "CASH" | "CARD" }

/** The bill for this cart and address. Every figure comes from the server; nothing is added up here. */
export function useCartQuote(slug: string, input: Input, version: unknown) {
  const items = input.items.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity, variantId: i.variantId ?? undefined, modifierIds: i.modifierIds }));
  const key = items.length ? JSON.stringify({ ...input.choice, items, area: input.area.trim(), point: input.point, scheduledFor: input.scheduledFor, payment: input.payment }) : "";
  const [state, setState] = useState<{ key: string; bill: CartQuote | null; error: string }>({ key: "", bill: null, error: "" });
  const load = useCallback(async (isCurrent: () => boolean) => {
    if (!key) return;
    try {
      const bill = await call<CartQuote>(`/api/public/r/${slug}/delivery/quote`, "POST", JSON.parse(key));
      if (isCurrent()) setState({ key, bill, error: "" });
    } catch (problem) {
      if (isCurrent()) setState((last) => ({ key, bill: last.bill, error: messageOf(problem) }));
    }
  }, [key, slug]);
  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = setTimeout(() => void load(() => current), 350);
    return () => { current = false; clearTimeout(timer); };
  }, [key, load, version]);

  const fresh = state.key === key;
  const waiting = !!key && !fresh;
  const bill = key ? state.bill : null;
  const error = fresh ? state.error : "";
  const retry = () => void load(() => true);
  const offers: OfferQuote = { quote: bill && ({ ...bill, problems: bill.benefitProblems } as unknown as Quote), error: "", waiting, retry };
  return { bill, error, waiting, retry, offers };
}
