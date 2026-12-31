"use client";

import { useCallback, useEffect, useState } from "react";
import { requestJson } from "@/features/staff/request";
import type { PosQuote } from "@/services/pos/rewards.service";
import type { PosData } from "@/services/pos/catalog.service";
import { toDraft, type Cart } from "./cart";

/** Keeps the server's price for the cart. `waiting` is true until it matches exactly what is on screen. */
export function useQuote(cart: Cart, { loyalty, delivery }: Pick<PosData, "loyalty" | "delivery">, sellable: boolean) {
  const going = cart.orderType === "DELIVERY" && !!delivery;
  const needed = sellable && (going || (loyalty.offers && (loyalty.happyHour || !!cart.customer || !!cart.couponCode)));
  const { orderType, customerId, couponCode, voucherIds, points, items, deliveryArea, deliveryPoint, deliveryFeeChange } = toDraft(cart);
  const place = going ? { deliveryArea, deliveryPoint, deliveryFeeChange: deliveryFeeChange && deliveryFeeChange.reason.trim().length > 2 ? deliveryFeeChange : null } : {};
  const key = needed ? JSON.stringify({ orderType, customerId, couponCode, voucherIds, points, items, ...place }) : "";
  const [state, setState] = useState<{ key: string; quote: PosQuote | null; error: string }>({ key: "", quote: null, error: "" });

  const load = useCallback(async (isCurrent: () => boolean) => {
    try {
      const quote = await requestJson<PosQuote>("/api/pos", "POST", { action: "quote", draft: JSON.parse(key) });
      if (isCurrent()) setState({ key, quote, error: "" });
    } catch (error) {
      if (isCurrent()) setState({ key, quote: null, error: error instanceof TypeError ? "Could not check offers. Check the connection." : (error as Error).message });
    }
  }, [key]);

  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = setTimeout(() => void load(() => current), 200);
    return () => { current = false; clearTimeout(timer); };
  }, [key, load]);

  const fresh = !!key && state.key === key;
  return { quote: key ? state.quote : null, error: fresh ? state.error : "", waiting: !!key && !fresh, retry: () => void load(() => true) };
}
