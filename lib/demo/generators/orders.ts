import { FIRST_ORDER_NUMBER, ORDER_NUMBER_SPACE, publicOrderNumber } from "@/lib/order-number";
import type { OrderStatus, OrderType, PaymentMethod } from "@prisma/client";
import { billTotals } from "@/lib/bill-totals";
import { DEMO_EMAIL_DOMAIN, demoPhone } from "../config";
import { money, type GeneratorContext } from "../context";
import { DEMO_ADDRESSES } from "../seed-data";
import type { ComboRef, DishRef } from "./menu";
import { personName, staffOf } from "./setup";

const METHODS: PaymentMethod[] = ["CASH", "CASH", "CASH", "CARD", "CARD", "EASYPAISA", "JAZZCASH", "BANK_TRANSFER"];
/** Looks random, yet never gives the same number twice: the step has no factor in common with the 900,000 numbers. */
const scattered = (index: number) => FIRST_ORDER_NUMBER + ((index + 1) * 536_971) % ORDER_NUMBER_SPACE;

const ACTIVE: OrderStatus[] = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "SERVED"];
const HOURS: [number, number][] = [[9, 8], [10, 6], [12, 10], [13, 16], [14, 10], [16, 6], [17, 7], [19, 14], [20, 18], [21, 14], [22, 8], [23, 3]];
const REWARD_POINTS = 50;

export interface OrderLine {
  id: string;
  menuItemId?: string;
  comboDealId?: string;
  quantity: number;
  modifierNames: string[];
  variantName: string | null;
}

export interface OrderRef {
  id: string;
  orderNumber: string;
  orderType: OrderType;
  status: OrderStatus;
  createdAt: Date;
  totalAmount: number;
  deliveryFee: number;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  tableId: string | null;
  lines: OrderLine[];
}

interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  points: number;
  visits: number;
  firstSeen: Date | null;
  dormant: boolean;
}

function customers(ctx: GeneratorContext): Customer[] {
  return Array.from({ length: ctx.counts.customers }, (_, i) => ({
    id: ctx.id("customer"),
    name: personName(ctx),
    email: `customer${i + 1}.${ctx.restaurantId}${DEMO_EMAIL_DOMAIN}`,
    phone: demoPhone(100_000 + i),
    points: 0,
    visits: 0,
    firstSeen: null,
    dormant: i % 12 === 11,
  }));
}

/** When each order was placed: busier on weekends and at meal times, and never in the future. */
function orderTimes(ctx: GeneratorContext, count: number): Date[] {
  const { rng } = ctx;
  const days = Array.from({ length: ctx.days }, (_, daysAgo) => {
    const weekday = ctx.at(daysAgo, 12).getUTCDay();
    const weekend = weekday === 0 || weekday === 6 ? 1.45 : weekday === 5 ? 1.3 : 1;
    const season = 1 + 0.2 * Math.sin((daysAgo / 365) * 2 * Math.PI);
    // The business slowly grows towards today.
    const growth = 1 - 0.35 * (daysAgo / Math.max(ctx.days, 365));
    return { value: daysAgo, weight: weekend * season * growth * rng.float(0.8, 1.2, 3) };
  });
  const hours = HOURS.map(([value, weight]) => ({ value, weight }));
  return Array.from({ length: count }, () => ctx.at(rng.weightedPick(days), rng.weightedPick(hours), rng.int(0, 59))).sort(
    (a, b) => a.getTime() - b.getTime()
  );
}

const after = (from: Date, minutes: number, limit: Date) => new Date(Math.min(from.getTime() + minutes * 60_000, limit.getTime()));

export function orders(ctx: GeneratorContext) {
  const { world, rng, restaurantId, now } = ctx;
  const dishes = ctx.shared.dishes as DishRef[];
  const combos = ctx.shared.combos as ComboRef[];
  const people = customers(ctx);
  const waiters = staffOf(ctx, "WAITER", "OWNER", "MANAGER");
  const cashiers = staffOf(ctx, "CASHIER", "OWNER", "MANAGER");
  const tables = world.table;

  const activeCount = Math.min(Math.ceil(ctx.counts.orders * 0.03), Math.ceil(tables.length * 0.7), 30);
  const past = orderTimes(ctx, ctx.counts.orders - activeCount);
  const live = Array.from({ length: activeCount }, (_, i) => new Date(now.getTime() - (activeCount - i) * 4 * 60_000));
  const freeTables = [...tables];
  const refs: OrderRef[] = [];

  [...past, ...live].forEach((createdAt, index) => {
    const active = index >= past.length;
    const status: OrderStatus = active ? ACTIVE[(index - past.length) % ACTIVE.length] : rng.chance(0.07) ? "CANCELLED" : "COMPLETED";
    let orderType: OrderType = rng.weightedPick([
      { value: "DINE_IN" as const, weight: 62 },
      { value: "TAKEAWAY" as const, weight: 20 },
      { value: "DELIVERY" as const, weight: 18 },
    ]);
    // Some deliveries are always under way, so the live map has riders on it.
    if (active && (index - past.length) % 3 === 1) orderType = "DELIVERY";
    if (orderType === "DINE_IN" && active && !freeTables.length) orderType = "TAKEAWAY";

    // A few loyal customers order far more often than the rest.
    const regular = !rng.chance(0.2) ? people[Math.floor(people.length * rng.next() ** 2)] : null;
    const recent = createdAt.getTime() > now.getTime() - 45 * 86_400_000;
    const customer = regular && !(regular.dormant && recent) ? regular : null;
    const customerName = customer?.name ?? "Walk-in Guest";

    let table: (typeof tables)[number] | null = null;
    if (orderType === "DINE_IN") {
      table = active ? freeTables.splice(rng.int(0, freeTables.length - 1), 1)[0] : rng.pick(tables);
    }

    const id = ctx.id("order");
    const orderNumber = publicOrderNumber(scattered(index));
    const lines: OrderLine[] = [];
    let subtotal = 0;
    const kitchen = status === "PREPARING" ? "PREPARING" : status === "READY" ? "READY" : status === "SERVED" || status === "COMPLETED" ? "SERVED" : "PENDING";

    for (let n = rng.weightedPick([{ value: 1, weight: 30 }, { value: 2, weight: 35 }, { value: 3, weight: 22 }, { value: 4, weight: 13 }]); n > 0; n--) {
      const line: OrderLine = { id: ctx.id("item"), quantity: rng.weightedPick([{ value: 1, weight: 70 }, { value: 2, weight: 24 }, { value: 3, weight: 6 }]), modifierNames: [], variantName: null };
      const base = { id: line.id, orderId: id, quantity: line.quantity, status: kitchen, createdAt } as const;
      if (rng.chance(0.08)) {
        const combo = rng.pick(combos);
        line.comboDealId = combo.id;
        subtotal += combo.price * line.quantity;
        world.orderItem.push({ ...base, comboDealId: combo.id, nameSnapshot: combo.name, unitPrice: combo.price });
      } else {
        const dish = dishes[Math.floor(dishes.length * rng.next() ** 1.4)];
        const variant = dish.variants.length && rng.chance(0.3) ? dish.variants[1] : dish.variants[0];
        const modifier = dish.modifiers.length && rng.chance(0.2) ? rng.pick(dish.modifiers) : null;
        const minutes = dish.prepMinutes * rng.float(0.6, 1.25, 2);
        const unitPrice = money(dish.price + (variant?.priceDelta ?? 0) + (modifier?.priceDelta ?? 0));
        line.menuItemId = dish.id;
        line.variantName = variant?.name ?? null;
        line.modifierNames = modifier ? [modifier.name] : [];
        subtotal += unitPrice * line.quantity;
        world.orderItem.push({
          ...base,
          menuItemId: dish.id,
          kitchenStationId: dish.stationId,
          ...(["READY", "SERVED"].includes(kitchen) ? { startedAt: after(createdAt, 5, now), readyAt: after(createdAt, 5 + minutes, now) } : {}),
          nameSnapshot: dish.name,
          unitPrice,
          selectedVariant: variant ? { ...variant } : undefined,
          selectedModifiers: modifier ? [{ ...modifier }] : undefined,
          notes: rng.chance(0.08) ? rng.pick(["Less spicy", "No onions", "Extra crispy", "Allergy: nuts"]) : null,
        });
      }
      lines.push(line);
    }
    subtotal = money(subtotal);

    let discount = 0;
    if (customer && status !== "CANCELLED") {
      if (customer.points >= REWARD_POINTS && rng.chance(0.3)) {
        discount = money(subtotal * 0.15);
        customer.points -= REWARD_POINTS;
        world.loyaltyTransaction.push({ id: ctx.id("loyalty"), restaurantId, customerId: customer.id, orderId: id, pointsDelta: -REWARD_POINTS, reason: `Redeemed ${REWARD_POINTS} pts for 15% off on ${orderNumber}`, createdAt });
      }
      customer.points += 10;
      customer.visits += 1;
      customer.firstSeen ??= createdAt;
      world.loyaltyTransaction.push({ id: ctx.id("loyalty"), restaurantId, customerId: customer.id, orderId: id, pointsDelta: 10, reason: `Earned 10 pts for order ${orderNumber}`, createdAt });
    }

    const delivery = orderType === "DELIVERY";
    const deliveryFee = delivery && subtotal < 2500 ? 150 : 0;
    const totals = billTotals(subtotal, discount, ctx.taxRate, ctx.serviceRate);
    const totalAmount = money(totals.totalAmount + deliveryFee);
    const method = rng.pick(METHODS);
    const approved = status !== "PENDING_APPROVAL" && status !== "CANCELLED";
    const waiter = waiters.length ? rng.pick(waiters) : null;
    const approvedAt = approved ? after(createdAt, rng.int(1, 4), now) : null;
    const readyAt = ["READY", "SERVED", "COMPLETED"].includes(status) ? after(createdAt, rng.int(12, 25), now) : null;
    const servedAt = ["SERVED", "COMPLETED"].includes(status) ? after(createdAt, rng.int(27, 34), now) : null;
    const completedAt = status === "COMPLETED" ? after(createdAt, rng.int(45, 75), now) : null;

    let sessionId: string | null = null;
    if (table) {
      sessionId = ctx.id("session");
      world.diningSession.push({
        id: sessionId,
        restaurantId,
        tableId: table.id!,
        status: active ? "OPEN" : "CLOSED",
        guestCount: rng.int(1, table.capacity ?? 4),
        openedById: waiter?.id ?? null,
        openedAt: createdAt,
        closedAt: active ? null : (completedAt ?? after(createdAt, 30, now)),
      });
      if (active) {
        table.status = "OCCUPIED";
        ctx.shared.occupied = [...((ctx.shared.occupied as [string, string][]) ?? []), [table.id!, sessionId]];
      }
    }

    world.order.push({
      id,
      restaurantId,
      orderNumber,
      orderType,
      status,
      priority: active && rng.chance(0.2) ? "RUSH" : rng.chance(0.1) ? "HIGH" : "NORMAL",
      tableId: table?.id ?? null,
      diningSessionId: sessionId,
      customerId: customer?.id ?? null,
      guestName: customerName,
      guestEmail: customer?.email ?? null,
      deliveryAddress: delivery ? rng.pick(DEMO_ADDRESSES) : null,
      deliveryPhone: delivery ? (customer?.phone ?? demoPhone(999)) : null,
      deliveryFee,
      subtotal,
      taxAmount: totals.taxAmount,
      serviceCharge: totals.serviceCharge,
      discountAmount: discount,
      totalAmount,
      approvedById: approved ? (waiter?.id ?? null) : null,
      approvedAt,
      readyAt,
      servedAt,
      completedAt,
      createdAt,
    });
    const row = world.order[world.order.length - 1];
    refs.push({ id, orderNumber, orderType, status, createdAt, totalAmount, deliveryFee, customerId: customer?.id ?? null, customerName, customerPhone: customer?.phone ?? demoPhone(999), paymentMethod: method, tableId: table?.id ?? null, lines });

    const pay = (amount: number, paidVia: PaymentMethod, at: Date, extra: { tip?: number; status?: "SUCCEEDED" | "FAILED" | "REFUNDED"; label?: string } = {}) => {
      const paymentId = ctx.id("payment");
      const tip = extra.tip ?? 0;
      const paymentStatus = extra.status ?? "SUCCEEDED";
      world.payment.push({ id: paymentId, restaurantId, orderId: id, amount, tipAmount: tip, totalPaid: money(amount + tip), method: paidVia, status: paymentStatus, provider: "MANUAL", isTestMode: true, splitLabel: extra.label ?? null, payerEmail: customer?.email ?? null, createdAt: at });
      if (paymentStatus !== "SUCCEEDED") return;
      row.tipAmount = money(Number(row.tipAmount ?? 0) + tip);
      const number = `DEMO-${restaurantId.slice(-6).toUpperCase()}-${world.digitalReceipt.length + 1}`;
      world.digitalReceipt.push({ id: ctx.id("receipt"), restaurantId, orderId: id, paymentId, receiptNumber: number, recipientEmail: customer?.email ?? null, emailedAt: customer ? at : null, createdAt: at, payload: { orderNumber, amount, tipAmount: tip, totalPaid: money(amount + tip), method: paidVia, splitLabel: extra.label ?? null } });
      if (cashiers.length && world.order.length % 25 === 0) {
        world.staffActivityLog.push({ id: ctx.id("activity"), restaurantId, userId: rng.pick(cashiers).id, action: `Recorded ${paidVia} payment for ${orderNumber} (${number})`, entityType: "Payment", entityId: paymentId, createdAt: at });
      }
    };

    if (status === "COMPLETED") {
      const at = completedAt!;
      const tip = rng.chance(0.22) ? rng.int(1, 6) * 50 : 0;
      if (rng.chance(0.03)) pay(totalAmount, "CARD", at, { status: "FAILED" });
      if (rng.chance(0.015)) pay(totalAmount, method, at, { status: "REFUNDED" });
      else if (orderType === "DINE_IN" && rng.chance(0.08)) {
        const half = money(totalAmount / 2);
        pay(half, "CASH", at, { label: "Guest 1" });
        pay(money(totalAmount - half), "CARD", at, { label: "Guest 2", tip });
      } else pay(totalAmount, method, at, { tip });
    } else if (status === "SERVED" && rng.chance(0.5)) {
      pay(money(totalAmount / 2), method, servedAt!, { label: "Part payment" });
    }

    if (approved && waiters.length && (active || index % 40 === 0)) {
      world.staffActivityLog.push({ id: ctx.id("activity"), restaurantId, userId: waiter!.id, action: `Updated order ${orderNumber} to APPROVED`, entityType: "Order", entityId: id, createdAt: approvedAt! });
    }
  });

  // Service calls: open on some occupied tables, resolved ones in the past.
  const occupied = ((ctx.shared.occupied as [string, string][]) ?? []).map(([tableId]) => tableId);
  const types = ["WAITER_CALL", "WATER", "BILL", "CUTLERY"] as const;
  occupied.slice(0, 5).forEach((tableId, i) =>
    world.serviceRequest.push({ id: ctx.id("request"), restaurantId, tableId, type: types[i % types.length], status: "OPEN", createdAt: new Date(now.getTime() - (i + 1) * 90_000) })
  );
  for (let i = 0; i < 40; i++) {
    const createdAt = ctx.at(rng.int(1, Math.max(1, ctx.days - 1)), rng.int(12, 22), rng.int(0, 59));
    world.serviceRequest.push({ id: ctx.id("request"), restaurantId, tableId: rng.pick(tables).id!, type: rng.pick(types), status: "RESOLVED", handledById: waiters.length ? rng.pick(waiters).id : null, createdAt, resolvedAt: after(createdAt, rng.int(2, 9), now) });
  }

  // Leftover tables show the other floor states.
  freeTables.slice(0, Math.ceil(tables.length * 0.08)).forEach((table) => (table.status = "NEEDS_CLEANING"));

  world.customer.push(
    ...people.map((c) => ({
      id: c.id,
      restaurantId,
      name: c.name,
      email: c.email,
      phone: c.phone,
      loyaltyPoints: c.points,
      totalVisits: c.visits,
      createdAt: c.firstSeen ?? ctx.at(rng.int(60, 300), 15),
    }))
  );
  ctx.shared.orders = refs;
}
