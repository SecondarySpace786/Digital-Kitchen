import { OptionError, priceDish } from "@/lib/pos/pricing";
import { NO_REWARDS, type PosDraft } from "@/lib/validations/pos";
import type { PosData } from "@/services/pos/catalog.service";

export type Line = PosDraft["items"][number];
export type Customer = { id: string; name: string | null; phone: string | null; email: string | null; loyaltyPoints: number };

export interface Cart extends Omit<PosDraft, "items" | "customerId"> {
  lines: Line[];
  customer: Customer | null;
  holdId: string | null;
}

export const emptyCart = (orderType: Cart["orderType"]): Cart => ({
  orderType, tableId: null, customer: null, guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", deliveryArea: "", deliveryPoint: null, deliveryFeeChange: null,
  discount: null, ...NO_REWARDS, notes: "", lines: [], holdId: null,
});

/** Carts saved in this browser before a field existed get its default. */
export const restoreCart = (cart: Cart): Cart => ({ ...emptyCart(cart.orderType), ...cart });

/** Lines with the same dish, options and note are one line; any difference keeps them apart. */
export const lineKey = (line: Line) =>
  [line.menuItemId ?? line.comboDealId, line.variantId, [...line.modifierIds].sort(), line.notes?.trim()].join("|");

export function addLine(lines: Line[], line: Line): Line[] {
  const key = lineKey(line);
  return lines.some((l) => lineKey(l) === key)
    ? lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.min(99, l.quantity + line.quantity) } : l))
    : [...lines, line];
}

/** Prices each line from the current menu. A line that can no longer be sold carries the reason. */
export function describeLines(lines: Line[], data: Pick<PosData, "dishes" | "combos">) {
  return lines.map((line) => {
    const key = lineKey(line);
    const gone = { ...line, key, name: "No longer on the menu", options: "", unitPrice: 0, problem: "Remove this item." };
    if (line.comboDealId) {
      const combo = data.combos.find((c) => c.id === line.comboDealId);
      return combo ? { ...line, key, name: combo.name, options: combo.contents, unitPrice: combo.price, problem: "" } : gone;
    }
    const dish = data.dishes.find((d) => d.id === line.menuItemId);
    if (!dish) return gone;
    try {
      const priced = priceDish(dish, line.variantId, line.modifierIds);
      const options = [priced.variant?.name, ...priced.modifiers.map((m) => m.name)].filter(Boolean).join(", ");
      return { ...line, key, name: dish.name, options, unitPrice: priced.unitPrice, problem: dish.isAvailable ? "" : "Sold out." };
    } catch (error) {
      if (!(error instanceof OptionError)) throw error;
      return { ...gone, name: dish.name, problem: error.message };
    }
  });
}

export type DescribedLine = ReturnType<typeof describeLines>[number];

export function toDraft({ lines, customer, ...cart }: Cart): PosDraft & { holdId?: never } {
  const draft = { ...cart, holdId: undefined };
  delete draft.holdId;
  if (draft.orderType !== "DELIVERY") draft.deliveryFeeChange = null;
  return { ...draft, customerId: customer?.id ?? null, items: lines };
}

export function fromDraft(draft: PosDraft, holdId: string, customer: Customer | null): Cart {
  const { items, ...rest } = draft;
  delete rest.customerId;
  return restoreCart({ ...rest, lines: items, customer, holdId, identityChecked: false });
}
