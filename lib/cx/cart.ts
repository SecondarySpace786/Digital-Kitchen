import { OptionError, priceDish } from "@/lib/pos/pricing";

/** What a guest chose. Names and prices are looked up when shown, so a saved cart never goes stale. */
export interface CartEntry {
  key: string;
  menuItemId?: string;
  comboDealId?: string;
  quantity: number;
  variantId?: string;
  modifierIds: string[];
  notes: string;
}

interface CartDish {
  id: string;
  name: string;
  basePrice: number;
  isAvailable: boolean;
  variants: { id: string; name: string; priceDelta: number; isDefault: boolean }[];
  modifiers: { id: string; name: string; groupName: string; priceDelta: number; isRequired: boolean; maxSelect: number }[];
}
export interface CartMenu {
  items: CartDish[];
  combos: { id: string; name: string; comboPrice: number; isAvailable: boolean }[];
}

export const keyOf = (entry: Omit<CartEntry, "key" | "quantity">) =>
  [entry.comboDealId ?? entry.menuItemId, entry.variantId ?? "", [...entry.modifierIds].sort().join(","), entry.notes.trim()].join("::");

export const makeEntry = (choice: Omit<CartEntry, "key">): CartEntry => ({ ...choice, key: keyOf(choice) });

const MAX_QUANTITY = 50;

/** Adds a choice, joining it with the same choice when that is already in the cart. */
export function addEntry(cart: CartEntry[], entry: CartEntry): CartEntry[] {
  return cart.some((e) => e.key === entry.key)
    ? cart.map((e) => (e.key === entry.key ? { ...e, quantity: Math.min(MAX_QUANTITY, e.quantity + entry.quantity) } : e))
    : [...cart, entry];
}

export const setQuantity = (cart: CartEntry[], key: string, quantity: number) =>
  cart.flatMap((e) => (e.key !== key ? [e] : quantity > 0 ? [{ ...e, quantity: Math.min(MAX_QUANTITY, quantity) }] : []));

export interface CartLineView {
  entry: CartEntry;
  name: string;
  options: string[];
  unitPrice: number;
  available: boolean;
}

export function describeEntry(entry: CartEntry, menu: CartMenu): CartLineView | null {
  if (entry.comboDealId) {
    const combo = menu.combos.find((c) => c.id === entry.comboDealId);
    return combo ? { entry, name: combo.name, options: [], unitPrice: combo.comboPrice, available: combo.isAvailable } : null;
  }
  const dish = menu.items.find((d) => d.id === entry.menuItemId);
  if (!dish) return null;
  try {
    const priced = priceDish(dish, entry.variantId, entry.modifierIds);
    return {
      entry, name: dish.name, unitPrice: priced.unitPrice, available: dish.isAvailable,
      options: [priced.variant?.name, ...priced.modifiers.map((m) => m.name)].filter((n): n is string => !!n),
    };
  } catch (error) {
    if (error instanceof OptionError) return { entry, name: dish.name, options: [], unitPrice: dish.basePrice, available: false };
    throw error;
  }
}
