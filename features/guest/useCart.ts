import { useCallback, useMemo, useState } from "react";
import { addEntry, describeEntry, setQuantity, type CartEntry, type CartLineView } from "@/lib/cx/cart";
import { nextSending, NOT_SENDING, withoutOrdered, type OrderedItem } from "@/lib/cx/unconfirmed-send";
import { sumMoney } from "@/lib/finance/money";
import { lineTotal } from "@/lib/pos/totals";
import { useGuest } from "./guest-context";
import { newRequestId } from "./parts";
import { useStored } from "./useStored";

interface SavedCart { savedAt: number; entries: CartEntry[] }
const EMPTY: SavedCart = { savedAt: 0, entries: [] };
/** A cart left behind on an earlier day is not offered again. */
const KEEP_MS = 12 * 3_600_000;

/** This guest's own cart. It survives a refresh and always shows today's names and prices. */
export function useCart() {
  const { data, token } = useGuest();
  const [saved, store] = useStored<SavedCart>(`tableos_cart_${token}`, EMPTY);
  const [removed, setRemoved] = useState<CartEntry | null>(null);
  const [openedAt] = useState(() => Date.now());
  const entries = useMemo(() => (openedAt - saved.savedAt > KEEP_MS ? [] : saved.entries), [openedAt, saved]);

  const change = useCallback(
    (update: (entries: CartEntry[]) => CartEntry[]) =>
      store((current) => ({ savedAt: Date.now(), entries: update(Date.now() - current.savedAt > KEEP_MS ? [] : current.entries) })),
    [store],
  );
  const lines = useMemo(() => entries.map((entry) => describeEntry(entry, data)).filter((line): line is CartLineView => !!line), [data, entries]);

  return {
    entries, lines, removed,
    count: lines.reduce((sum, line) => sum + line.entry.quantity, 0),
    subtotal: sumMoney(lines.map((line) => lineTotal(line.unitPrice, line.entry.quantity))),
    add: (entry: CartEntry) => change((current) => addEntry(current, entry)),
    setQuantity: (entry: CartEntry, quantity: number) => {
      setRemoved(quantity > 0 ? null : entry);
      change((current) => setQuantity(current, entry.key, quantity));
    },
    replace: (oldKey: string, entry: CartEntry) => change((current) => addEntry(current.filter((e) => e.key !== oldKey), entry)),
    undo: () => {
      if (removed) change((current) => addEntry(current, removed));
      setRemoved(null);
    },
    remove: useCallback((ordered: OrderedItem[]) => change((current) => withoutOrdered(current, ordered)), [change]),
    clear: useCallback(() => {
      setRemoved(null);
      change(() => []);
    }, [change]),
  };
}
export type Cart = ReturnType<typeof useCart>;

/**
 * One id per thing being sent, kept across a refresh. Sending the same content again after a
 * lost connection reuses the id, so the server recognises the repeat.
 */
export function useSendId(name: string) {
  const { token } = useGuest();
  const [pending, store] = useStored(`tableos_send_${name}_${token}`, NOT_SENDING);
  const begin = (content: unknown) => {
    const sending = nextSending(pending, JSON.stringify(content), newRequestId);
    store(sending);
    return { requestId: sending.id, unconfirmedIds: sending.earlier };
  };
  return {
    begin,
    idFor: (content: unknown) => begin(content).requestId,
    clear: () => store(NOT_SENDING),
  };
}
