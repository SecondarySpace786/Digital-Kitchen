export const SPLIT_MODES = ["FULL", "EQUAL", "MY_ITEMS", "SELECTED_ITEMS", "CUSTOM", "FOR_GUEST", "SPLIT_SHARED"] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

export interface BillLine {
  id: string;
  /** Menu price times quantity, before tax, service and discount. */
  price: number;
  participantId: string | null;
  isShared: boolean;
  /** Who splits a shared line. Empty means every participant. */
  sharedWith: string[];
}

export interface BillPayment {
  cents: number;
  participantId: string | null;
  mode: string;
  ways: number | null;
  items: { orderItemId: string; cents: number }[];
}

export interface BillOrder {
  id: string;
  total: number;
  lines: BillLine[];
  /** Confirmed payments and those waiting for staff; both hold their part of the bill. */
  payments: BillPayment[];
}

export interface SplitRequest {
  mode: SplitMode;
  /** Whose share is being paid. */
  participantId?: string | null;
  ways?: number;
  itemIds?: string[];
  amount?: number;
}

export interface OrderShare {
  orderId: string;
  cents: number;
  items: { orderItemId: string; cents: number }[];
}

export const toCents = (value: number) => Math.round(value * 100);
export const fromCents = (cents: number) => cents / 100;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Divides cents by weight so the parts always add up to the total. */
export function allocate(totalCents: number, weights: number[]): number[] {
  const weight = sum(weights);
  if (weight <= 0) return weights.map((_, i) => (i === 0 ? totalCents : 0));
  const exact = weights.map((w) => (totalCents * w) / weight);
  const parts = exact.map(Math.floor);
  const byRemainder = exact
    .map((value, i) => ({ i, rest: value - parts[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let left = totalCents - sum(parts), n = 0; left > 0; left--, n++) parts[byRemainder[n % parts.length].i]++;
  return parts;
}

export const equalShares = (totalCents: number, ways: number) => allocate(totalCents, Array(Math.max(1, Math.floor(ways))).fill(1));

interface SharedLine {
  id: string;
  isShared: boolean;
  /** What this line costs once tax, service and discount are spread over the bill. */
  cents: number;
  portions: Map<string, number>;
}

/** Spreads an order's real total over its lines, then each line over the people who owe it. */
export function shareLines(order: BillOrder, participants: string[]): SharedLine[] {
  const totals = allocate(toCents(order.total), order.lines.map((line) => toCents(line.price)));
  return order.lines.map((line, i) => {
    const chosen = line.sharedWith.filter((id) => participants.includes(id));
    const owners = line.isShared ? (chosen.length ? chosen : participants) : line.participantId ? [line.participantId] : [];
    const parts = owners.length ? equalShares(totals[i], owners.length) : [];
    return { id: line.id, isShared: line.isShared, cents: totals[i], portions: new Map(owners.map((id, n) => [id, parts[n]])) };
  });
}

export const orderRemaining = (order: BillOrder) => Math.max(0, toCents(order.total) - sum(order.payments.map((p) => p.cents)));

/** Never lets item amounts exceed what the order still owes. */
function capItems(items: OrderShare["items"], limit: number) {
  let left = limit;
  return items.flatMap((item) => {
    const cents = Math.min(item.cents, left);
    left -= cents;
    return cents > 0 ? [{ ...item, cents }] : [];
  });
}

function itemShares(order: BillOrder, participants: string[], request: SplitRequest): OrderShare {
  const paid = order.payments.flatMap((p) => p.items.map((item) => ({ ...item, participantId: p.participantId })));
  const who = request.participantId ?? "";
  const items = shareLines(order, participants).map((line) => {
    const mine = paid.filter((p) => p.orderItemId === line.id);
    const lineLeft = line.cents - sum(mine.map((p) => p.cents));
    if (request.mode === "SELECTED_ITEMS") {
      return { orderItemId: line.id, cents: request.itemIds?.includes(line.id) ? Math.max(0, lineLeft) : 0 };
    }
    if (request.mode === "MY_ITEMS" && line.isShared) return { orderItemId: line.id, cents: 0 };
    const already = sum(mine.filter((p) => p.participantId === who).map((p) => p.cents));
    return { orderItemId: line.id, cents: Math.max(0, Math.min((line.portions.get(who) ?? 0) - already, lineLeft)) };
  });
  const capped = capItems(items, orderRemaining(order));
  return { orderId: order.id, cents: sum(capped.map((item) => item.cents)), items: capped };
}

/** Takes an amount from each order in turn. */
function takeFrom(orders: BillOrder[], cents: number): OrderShare[] {
  let left = cents;
  return orders.map((order) => {
    const part = Math.min(left, orderRemaining(order));
    left -= part;
    return { orderId: order.id, cents: part, items: [] };
  });
}

/** What a payer owes per order for the chosen split, never more than what is still unpaid. */
export function quoteSplit(orders: BillOrder[], participants: string[], request: SplitRequest): OrderShare[] {
  const remaining = sum(orders.map(orderRemaining));
  const shares = (() => {
    switch (request.mode) {
      case "FULL":
        return takeFrom(orders, remaining);
      case "CUSTOM":
        return takeFrom(orders, Math.min(remaining, Math.max(0, toCents(request.amount ?? 0))));
      case "EQUAL": {
        const ways = Math.max(1, Math.floor(request.ways ?? 1));
        const parts = equalShares(sum(orders.map((o) => toCents(o.total))), ways);
        // One payer covering several orders is still one share, so shares are counted by amount.
        const settled = sum(orders.flatMap((o) => o.payments.filter((p) => p.mode === "EQUAL" && p.ways === ways).map((p) => p.cents)));
        let taken = 0;
        let covered = 0;
        while (taken < ways && covered + parts[taken] <= settled) covered += parts[taken++];
        return takeFrom(orders, Math.min(remaining, parts[taken] ?? remaining));
      }
      default:
        return orders.map((order) => itemShares(order, participants, request));
    }
  })();
  return shares.filter((share) => share.cents > 0);
}

/** Every participant's own total, plus anything nobody has claimed. */
export function participantTotals(orders: BillOrder[], participants: string[]) {
  const totals = new Map(participants.map((id) => [id, 0]));
  let unclaimed = 0;
  for (const order of orders) {
    for (const line of shareLines(order, participants)) {
      if (!line.portions.size) unclaimed += line.cents;
      for (const [id, cents] of line.portions) totals.set(id, (totals.get(id) ?? 0) + cents);
    }
  }
  return { totals, unclaimed };
}
