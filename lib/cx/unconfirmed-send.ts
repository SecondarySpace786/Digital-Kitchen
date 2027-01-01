/** An order that was sent and has not been answered yet. `earlier` are other orders that never got an answer either. */
export interface Sending { id: string; content: string; earlier: string[] }
export const NOT_SENDING: Sending = { id: "", content: "", earlier: [] };
const MOST = 5;

/** The same content keeps its id, so a repeat is recognised. Changed content gets a new one and remembers the old, which may have arrived after all. */
export function nextSending(now: Partial<Sending>, content: string, newId: () => string): Sending {
  if (now.id && now.content === content) return { id: now.id, content, earlier: now.earlier ?? [] };
  return { id: newId(), content, earlier: [...(now.earlier ?? []), ...(now.id ? [now.id] : [])].slice(-MOST) };
}

export interface OrderedItem { menuItemId?: string | null; comboDealId?: string | null; variantId?: string | null; modifierIds: string[]; notes?: string | null; quantity: number }
const same = (a: OrderedItem, b: OrderedItem) =>
  (a.comboDealId ?? a.menuItemId) === (b.comboDealId ?? b.menuItemId) && (a.variantId ?? "") === (b.variantId ?? "") && (a.notes ?? "").trim() === (b.notes ?? "").trim() && [...a.modifierIds].sort().join() === [...b.modifierIds].sort().join();

/** The cart without what an order that did arrive already contains. */
export function withoutOrdered<T extends OrderedItem>(cart: T[], ordered: OrderedItem[]): T[] {
  const left = ordered.map((item) => ({ ...item }));
  return cart.flatMap((entry) => {
    let { quantity } = entry;
    for (const item of left) {
      if (!same(entry, item)) continue;
      const used = Math.min(quantity, item.quantity);
      quantity -= used;
      item.quantity -= used;
    }
    return quantity > 0 ? [{ ...entry, quantity }] : [];
  });
}

export interface EarlierOrder { orderNumber: string; items: OrderedItem[] }
export const EARLIER_ARRIVED = "EARLIER_ORDER_ARRIVED";
