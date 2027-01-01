import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";
import { generateLocalOrderNumber } from "@/lib/order-number";
import type { SlipData } from "@/lib/pos/receipt";
import { lineTotal, type PosTotals } from "@/lib/pos/totals";
import { isWaiting, type LocalSale } from "@/lib/offline/records";
import type { PosDraft } from "@/lib/validations/pos";
import type { PosData } from "@/services/pos/catalog.service";
import type { Cart, DescribedLine } from "./cart";

export interface CashTaken { tenders: { method: string; amount: number; label?: string }[]; tip: number; cashReceived: number; handOver: boolean }
export const NO_CASH: CashTaken = { tenders: [], tip: 0, cashReceived: 0, handOver: false };

/** Only cash can be accepted without asking the server. */
export const isCashOnly = (payment: Pick<CashTaken, "tenders">) => payment.tenders.every((t) => t.method === "CASH");

/** Why this cart cannot be sold without a connection, or nothing. */
export function offlineProblem(cart: Cart, data: Pick<PosData, "delivery" | "settings" | "supervisor">, subtotal: number) {
  if (cart.couponCode || cart.points || cart.voucherIds.length || cart.redeemReward) return "Coupons, points and rewards can only be checked online. Remove them, or wait for the connection.";
  if (cart.orderType === "DELIVERY" && data.delivery) return "Delivery prices depend on the distance, which can only be checked online. Hold this order on the device, or sell it as takeaway.";
  const { discount } = cart;
  const percent = !discount ? 0 : discount.type === "PERCENT" ? discount.value : subtotal ? (discount.value / subtotal) * 100 : 0;
  if (percent > data.settings.maxDiscountPercent + 0.001 && !data.supervisor) return `Discounts above ${data.settings.maxDiscountPercent}% need a manager.`;
  return "";
}

interface Seller { data: PosData; deviceId: string; now?: Date; id?: string }

const base = ({ data, deviceId, now = new Date(), id }: Seller) => ({
  version: 1 as const, id: id ?? crypto.randomUUID(), restaurantId: data.restaurant.id, userId: data.viewerId, userName: data.user.name ?? "", deviceId, localReference: generateLocalOrderNumber(), takenAt: now.toISOString(),
  status: "PENDING" as const, attempts: 0, nextTryAt: 0, problem: null, orderIds: [], orderNumber: null, syncedAt: null,
});

const slipHead = ({ data, now = new Date() }: Seller, localReference: string): Pick<SlipData, "restaurant" | "currency" | "receiptNumber" | "provisional" | "cashier" | "date"> => ({
  restaurant: { name: data.restaurant.name, address: data.restaurant.address, phone: data.restaurant.phone, taxRegistrationNumber: data.restaurant.taxRegistrationNumber, footer: data.restaurant.footer, taxLabel: data.restaurant.taxLabel },
  currency: data.restaurant.currency, receiptNumber: null, provisional: localReference, cashier: data.user.name, date: now.toLocaleString("en-GB", { timeZone: data.restaurant.timezone }),
});

const cashOf = (payment: CashTaken) => sumMoney([...payment.tenders.map((t) => t.amount), payment.tip]);
const tenders = (payment: CashTaken) => payment.tenders.map((t) => ({ ...t, method: "CASH" as const }));
const change = (payment: CashTaken) => (payment.cashReceived ? sumMoney([payment.cashReceived, -cashOf(payment)]) : 0);

/** A new order, with or without its cash, exactly as it was agreed at the till. */
export function newLocalSale(seller: Seller, input: { cart: Cart; draft: PosDraft; lines: DescribedLine[]; totals: PosTotals; payment: CashTaken; withOffers: boolean; discounts?: SlipData["discounts"]; extraItems?: { name: string; quantity: number; unitPrice: number }[] }): LocalSale {
  const { data } = seller;
  const { cart, draft, lines, totals, payment } = input;
  const head = base(seller);
  const isDelivery = cart.orderType === "DELIVERY";
  return {
    ...head, dependsOn: null, withOffers: input.withOffers, total: totals.total, cash: payment.tenders.length ? cashOf(payment) : 0,
    sale: { draft, orderIds: [], holdId: cart.holdId, handOver: payment.handOver, tip: payment.tip, tenders: tenders(payment), cashReceived: payment.cashReceived },
    sold: { lines: lines.map((l) => ({ name: l.name, unitPrice: l.unitPrice })), taxRate: data.restaurant.taxRate, serviceRate: cart.orderType === "DINE_IN" ? data.restaurant.serviceRate : 0, deliveryFee: isDelivery ? totals.deliveryFee : 0 },
    slip: {
      ...slipHead(seller, head.localReference), orderNumber: head.localReference, orderType: cart.orderType, tableNumber: data.tables.find((t) => t.id === cart.tableId)?.number ?? null, customer: cart.customer?.name ?? (cart.guestName || null),
      items: [
        ...lines.map((l) => ({ name: l.name, options: l.options, notes: l.notes?.trim() || null, quantity: l.quantity, unitPrice: l.unitPrice, total: lineTotal(l.unitPrice, l.quantity) })),
        ...(input.extraItems ?? []).map((l) => ({ name: l.name, options: "", notes: null, quantity: l.quantity, unitPrice: l.unitPrice, total: lineTotal(l.unitPrice, l.quantity) })),
      ],
      subtotal: totals.subtotal, discount: totals.discount, discounts: input.discounts, tax: totals.tax, serviceCharge: totals.serviceCharge, deliveryFee: totals.deliveryFee, total: totals.total, tip: payment.tip,
      payments: payment.tenders.map((t) => ({ method: t.method, amount: t.amount, label: t.label ?? null })), balance: sumMoney([totals.total, ...payment.tenders.map((t) => -t.amount)]),
      ...(payment.cashReceived ? { cashReceived: payment.cashReceived, change: change(payment) } : {}),
    },
  };
}

export interface OpenOrder { id: string; orderNumber: string; balance: number; /** The sale on this device that made the order. */ localId?: string }

/** Cash against open bills. Orders that exist only on this device are paid by a sale of their own, which waits for the order to arrive. */
export function localSettlement(seller: Seller, orders: OpenOrder[], payment: CashTaken, place: { orderType: string; tableNumber: string | null }): LocalSale[] {
  const server = orders.filter((o) => !o.localId);
  const groups = [...(server.length ? [server] : []), ...orders.filter((o) => o.localId).map((o) => [o])];
  let left = toMinor(sumMoney(payment.tenders.map((t) => t.amount)));
  return groups.flatMap((group, index) => {
    const due = sumMoney(group.map((o) => o.balance));
    const taken = fromMinor(Math.min(left, toMinor(due)));
    left -= toMinor(taken);
    if (!taken) return [];
    const tip = index === 0 ? payment.tip : 0;
    const head = base(index === 0 ? seller : { ...seller, id: undefined });
    const single = groups.length === 1;
    const part: CashTaken = { handOver: false, tip, tenders: single ? payment.tenders : [{ method: "CASH", amount: taken }], cashReceived: single ? payment.cashReceived : 0 };
    return [{
      ...head, dependsOn: group[0].localId ?? null, withOffers: false, total: due, cash: cashOf(part),
      sale: { draft: null, orderIds: group[0].localId ? [] : group.map((o) => o.id), holdId: null, handOver: false, tip, tenders: tenders(part), cashReceived: part.cashReceived },
      sold: { lines: [], taxRate: 0, serviceRate: 0, deliveryFee: 0 },
      slip: {
        ...slipHead(seller, head.localReference), orderNumber: group.map((o) => o.orderNumber).join(", "), ...place, customer: null, items: [], subtotal: due, discount: 0, tax: 0, serviceCharge: 0, deliveryFee: 0, total: due, tip,
        payments: part.tenders.map((t) => ({ method: t.method, amount: t.amount, label: t.label ?? null })), balance: sumMoney([due, -taken]),
        ...(part.cashReceived ? { cashReceived: part.cashReceived, change: change(part) } : {}),
      },
    }];
  });
}

type Tables = PosData["tables"];
export type TillTable = Omit<Tables[number], "orders"> & { orders: (Tables[number]["orders"][number] & { localId?: string })[] };

/** The tables with what this device has sold or collected on top of what the server last said, so nobody is billed twice. */
export function withLocalSales(tables: Tables, sales: LocalSale[]): TillTable[] {
  const waiting = sales.filter((s) => isWaiting(s));
  if (!waiting.length) return tables;
  const collected = (match: (s: LocalSale) => boolean) => waiting.filter((s) => !s.sale.draft && match(s)).map((s) => sumMoney(s.sale.tenders.map((t) => t.amount)));
  return tables.map((table) => {
    // One payment can cover several orders, so it is taken off them in turn.
    const paid = new Map(waiting.filter((s) => !s.sale.draft && s.sale.orderIds.length).map((s) => [s.id, toMinor(sumMoney(s.sale.tenders.map((t) => t.amount)))]));
    const known = table.orders.map((order) => {
      let balance = toMinor(order.balance);
      for (const sale of waiting) {
        const left = paid.get(sale.id) ?? 0;
        if (!left || !sale.sale.orderIds.includes(order.id)) continue;
        const used = Math.min(left, balance);
        balance -= used;
        paid.set(sale.id, left - used);
      }
      return { ...order, balance: fromMinor(balance) };
    });
    const made = waiting.filter((s) => s.sale.draft?.orderType === "DINE_IN" && s.sale.draft.tableId === table.id).map((s) => ({
      id: s.id, localId: s.id, orderNumber: s.localReference, status: "WAITING_TO_SEND", total: s.total, awaitingReview: false, fromGuest: false,
      balance: sumMoney([s.total, ...s.sale.tenders.map((t) => -t.amount), ...collected((c) => c.dependsOn === s.id).map((c) => -c)]),
    }));
    return made.length || known.some((o, i) => o.balance !== table.orders[i].balance) ? { ...table, status: made.length && table.status === "AVAILABLE" ? "OCCUPIED" : table.status, orders: [...known, ...made] } : table;
  }) as TillTable[];
}
