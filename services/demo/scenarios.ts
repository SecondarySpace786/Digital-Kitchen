import "server-only";
import type { OrderStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { transferVisit } from "@/services/dining-session.service";
import { updateOrderStatus } from "@/services/operations.service";
import { deliveryReady } from "@/services/delivery/ready";
import { updateTableStatus } from "@/services/table.service";
import { consumeStock, levelsOf, lockIngredients } from "@/services/inventory/stock.service";
import {
  approveOrder, callWaiter, demoEnv, guestArrives, leaveReview, makeReservation, newDelivery, takePayment, type DemoEnv,
} from "./events";
import { analyticsScenarios } from "./analytics-scenarios";
import { CARE_SCENARIOS } from "./care-scenarios";
import { DELIVERY_SCENARIOS, everyRiderOffline } from "./delivery-scenarios";
import { FINANCE_SCENARIOS } from "./finance-scenarios";
import { LOYALTY_SCENARIOS } from "./loyalty-scenarios";
import { MARKETING_SCENARIOS } from "./marketing-scenarios";
import { NETWORK_SCENARIOS } from "./network-scenarios";
import { POS_SCENARIOS } from "./pos-scenarios";
import { withLease } from "./lease";
import { appendLog } from "./simulation.service";

export interface Scenario {
  id: string;
  label: string;
  expect: string;
  href: string;
  /** Heading in the Demo & Testing panel. */
  group?: string;
  run: (env: DemoEnv) => Promise<unknown>;
}

const DAY = 86_400_000;
const FLOW: OrderStatus[] = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "SERVED"];

/** Repeats a step. A refusal by a business rule (no stock left) skips that one only. */
const times = async (n: number, step: () => Promise<unknown>) => {
  let refused: unknown;
  let done = 0;
  for (let i = 0; i < n; i++) {
    try {
      await step();
      done++;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      refused = error;
    }
  }
  if (!done) throw refused;
};

async function freeTable(env: DemoEnv, minimumSeats = 1) {
  const table = await prisma.table.findFirst({ where: { restaurantId: env.restaurantId, isActive: true, status: "AVAILABLE", capacity: { gte: minimumSeats } } });
  if (!table) throw new AppError('No free table for this. Run "Empty restaurant" first.', 409);
  return table;
}

/** Places a new table order and walks it through the real status changes. */
async function orderAt(env: DemoEnv, status: OrderStatus) {
  await guestArrives(env, 2);
  const order = await prisma.order.findFirstOrThrow({
    where: { restaurantId: env.restaurantId, status: "PENDING_APPROVAL" },
    orderBy: { createdAt: "desc" },
  });
  for (const next of FLOW.slice(1, FLOW.indexOf(status) + 1)) await updateOrderStatus(env.viewer, order.id, next);
  return order;
}

async function cancelActive(env: DemoEnv) {
  const orders = await prisma.order.findMany({
    where: { restaurantId: env.restaurantId, status: { in: FLOW }, payments: { none: { status: "SUCCEEDED" } } },
    select: { id: true },
  });
  for (const order of orders) await updateOrderStatus(env.viewer, order.id, "CANCELLED");
}

/** Settles part-paid bills and cancels unpaid orders, so every visit can close. */
async function emptyFloor(env: DemoEnv) {
  await cancelActive(env);
  while (await takePayment(env));
  await setTables(env, "AVAILABLE");
}

async function setTables(env: DemoEnv, status: "OCCUPIED" | "AVAILABLE") {
  const tables = await prisma.table.findMany({ where: { restaurantId: env.restaurantId, isActive: true, status: { not: status } }, select: { id: true } });
  for (const table of tables) await updateTableStatus(env.viewer, table.id, status);
}

/** Writes stock off until `keep` of the minimum level is left. */
async function drain(env: DemoEnv, count: number, keep: number, type: "CORRECTION" | "WASTAGE" = "CORRECTION") {
  const ingredients = await prisma.ingredient.findMany({
    where: { restaurantId: env.restaurantId },
    include: { batches: true },
    orderBy: { averageCost: "desc" },
    take: count,
  });
  for (const ingredient of ingredients) {
    await prisma.$transaction(async (tx) => {
      const locked = (await lockIngredients(tx, env.restaurantId, [ingredient.id])).get(ingredient.id)!;
      const batches = await tx.ingredientBatch.findMany({ where: { ingredientId: ingredient.id, remaining: { not: 0 } } });
      const spare = levelsOf(batches).usable - Number(locked.reserved) - Number(locked.minimumStock) * keep;
      if (spare <= 0) return;
      const cost = await consumeStock(tx, locked, { type, quantity: Math.floor(spare), strict: false, reason: "Demo scenario" });
      if (type === "WASTAGE") {
        await tx.wastage.create({ data: { restaurantId: env.restaurantId, ingredientId: ingredient.id, quantity: Math.floor(spare), cost, reason: "Storage Damage", userName: env.viewer.name } });
      }
    });
  }
}

export const SCENARIOS: Scenario[] = [
  { id: "full-house", label: "Fully occupied", expect: "Every table is occupied.", href: "/dashboard/floor", run: (env) => setTables(env, "OCCUPIED") },
  { id: "empty", label: "Empty restaurant", expect: "Unpaid open orders are cancelled and every table is free.", href: "/dashboard/floor", run: emptyFloor },
  { id: "dinner-rush", label: "Dinner rush", expect: "12 new orders, half already approved.", href: "/kds", run: async (env) => { await times(12, () => guestArrives(env)); await times(6, () => approveOrder(env)); } },
  { id: "kitchen-overload", label: "Kitchen overload", expect: "15 tickets waiting in the kitchen.", href: "/kds", run: (env) => times(15, () => orderAt(env, "APPROVED")) },
  { id: "orders-20", label: "20 simultaneous orders", expect: "20 new orders await approval.", href: "/dashboard/approvals", run: (env) => Promise.all(Array.from({ length: 20 }, () => guestArrives(env))) },
  { id: "orders-50", label: "50 simultaneous orders", expect: "50 new orders await approval.", href: "/dashboard/approvals", run: async (env) => { await times(5, () => Promise.all(Array.from({ length: 10 }, () => guestArrives(env)))); } },
  { id: "approvals", label: "Pending approvals", expect: "8 guest orders need a waiter.", href: "/dashboard/approvals", run: (env) => times(8, () => guestArrives(env)) },
  { id: "ready", label: "Ready orders waiting", expect: "5 orders ready to serve.", href: "/dashboard/orders", run: (env) => times(5, () => orderAt(env, "READY")) },
  { id: "waiter-calls", label: "Waiter calls", expect: "Several tables are calling.", href: "/dashboard/floor", run: (env) => times(5, () => callWaiter(env)) },
  {
    id: "reservation-conflict", label: "Reservation conflict", expect: "Two bookings for one table at the same time.", href: "/dashboard/bookings",
    run: async (env) => {
      const table = await prisma.table.findFirstOrThrow({ where: { restaurantId: env.restaurantId } });
      const reservedFor = new Date(Date.now() + 2 * 3_600_000);
      await prisma.tableBooking.createMany({
        data: ["First", "Second"].map((name) => ({ restaurantId: env.restaurantId, guestName: `${name} party (demo)`, guestPhone: "+920000000001", partySize: 2, tableNumber: table.number, type: "RESERVATION" as const, status: "CONFIRMED" as const, reservedFor })),
      });
    },
  },
  { id: "large-group", label: "Large group arrival", expect: "A party of 12 joins the waitlist.", href: "/dashboard/bookings", run: (env) => makeReservation(env, "WAITLIST", 12) },
  {
    id: "transfer", label: "Table transfer", expect: "A seated party moves to a free table.", href: "/dashboard/floor",
    run: async (env) => {
      await orderAt(env, "APPROVED");
      const from = await prisma.table.findFirst({ where: { restaurantId: env.restaurantId, activeSessionId: { not: null } }, include: { activeSession: true } });
      if (!from) throw new AppError("No seated table to move. Seat a party first.", 409);
      const to = await freeTable(env, from.activeSession?.guestCount ?? 1);
      await prisma.$transaction((tx) => transferVisit(tx, env.restaurantId, from.id, to.id));
    },
  },
  {
    id: "multiple-guests", label: "Multiple guests at one table", expect: "Three separate orders on one table.", href: "/dashboard/orders",
    run: async (env) => {
      const table = await freeTable(env);
      await times(3, () => guestArrives(env, 1, table.id));
    },
  },
  { id: "split-bill", label: "Split bill", expect: "A served bill is half paid.", href: "/dashboard/payments", run: async (env) => { await orderAt(env, "SERVED"); await takePayment(env, 0.5); } },
  { id: "partial-payment", label: "Partial payment", expect: "A served bill has 30% paid.", href: "/dashboard/payments", run: async (env) => { await orderAt(env, "SERVED"); await takePayment(env, 0.3); } },
  {
    id: "failed-payment", label: "Failed payment", expect: "A failed card attempt on an open bill.", href: "/dashboard/payments",
    run: async (env) => {
      const order = await orderAt(env, "SERVED");
      await prisma.payment.create({ data: { restaurantId: env.restaurantId, orderId: order.id, amount: order.totalAmount, totalPaid: order.totalAmount, method: "CARD", status: "FAILED", provider: "MANUAL", isTestMode: true } });
    },
  },
  { id: "refund-request", label: "Refund request", expect: "A table asks for a refund.", href: "/dashboard/floor", run: async (env) => { await orderAt(env, "SERVED"); await takePayment(env); await callWaiter(env, "OTHER", "Refund requested: wrong dish"); } },
  {
    id: "late-delivery", label: "Late delivery", expect: "A delivery past its promised time.", href: "/dashboard/delivery",
    run: async (env) => {
      await newDelivery(env);
      const delivery = await prisma.delivery.findFirstOrThrow({ where: { restaurantId: env.restaurantId }, orderBy: { createdAt: "desc" } });
      await prisma.delivery.update({ where: { id: delivery.id }, data: { estimatedDeliveryAt: new Date(Date.now() - 25 * 60_000), createdAt: new Date(Date.now() - 60 * 60_000) } });
      if (await deliveryReady()) {
        const late = new Date(Date.now() - 25 * 60_000);
        await prisma.deliveryJob.updateMany({ where: { deliveryId: delivery.id }, data: { promisedTo: late, etaTo: late } });
      }
    },
  },
  { id: "no-rider", label: "Rider unavailable", expect: "Every rider is offline.", href: "/dashboard/delivery?tab=riders", run: async (env) => (await deliveryReady()) ? everyRiderOffline(env) : prisma.deliveryRider.updateMany({ where: { restaurantId: env.restaurantId }, data: { availability: "OFFLINE" } }) },
  { id: "complaint", label: "Customer complaint", expect: "A two-star review with a complaint.", href: "/dashboard/reviews", run: (env) => leaveReview(env, 2, "Order was late and the food was cold.") },
  { id: "one-star", label: "One-star review", expect: "A new one-star review.", href: "/dashboard/reviews", run: (env) => leaveReview(env, 1, "Very disappointed with today's visit.") },
  { id: "low-stock", label: "Low inventory", expect: "Several ingredients fall below minimum.", href: "/dashboard/inventory", run: (env) => drain(env, 6, 0.5) },
  { id: "out-of-stock", label: "Out of stock", expect: "Costly ingredients run out.", href: "/dashboard/inventory", run: (env) => drain(env, 2, 0) },
  {
    id: "expired", label: "Expired ingredients", expect: "Some batches are past expiry.", href: "/dashboard/inventory",
    run: async (env) => {
      const batches = await prisma.ingredientBatch.findMany({ where: { restaurantId: env.restaurantId, remaining: { gt: 0 } }, take: 4, select: { id: true } });
      await prisma.ingredientBatch.updateMany({ where: { id: { in: batches.map((b) => b.id) } }, data: { expiresAt: new Date(Date.now() - 2 * DAY) } });
    },
  },
  {
    id: "supplier-overdue", label: "Supplier payment overdue", expect: "A received purchase is unpaid and past due.", href: "/dashboard/inventory",
    run: async (env) => {
      const order = await prisma.purchaseOrder.findFirstOrThrow({ where: { restaurantId: env.restaurantId, status: "RECEIVED" }, orderBy: { orderDate: "desc" } });
      await prisma.supplierPayment.deleteMany({ where: { restaurantId: env.restaurantId, purchaseOrderId: order.id } });
      await prisma.purchaseOrder.update({ where: { id: order.id }, data: { dueAt: new Date(Date.now() - 20 * DAY) } });
    },
  },
  {
    id: "absence", label: "Staff absence", expect: "Three staff have no shift today.", href: "/dashboard/staff",
    run: async (env) => {
      const since = new Date(Date.now() - DAY);
      const shifts = await prisma.staffShift.findMany({ where: { restaurantId: env.restaurantId, clockInAt: { gte: since } }, take: 3, select: { userId: true } });
      await prisma.staffShift.deleteMany({ where: { restaurantId: env.restaurantId, clockInAt: { gte: since }, userId: { in: shifts.map((s) => s.userId) } } });
    },
  },
  { id: "high-revenue", label: "High-revenue day", expect: "Ten large bills served and paid.", href: "/dashboard/analytics", run: (env) => times(10, async () => { await orderAt(env, "SERVED"); await takePayment(env); }) },
  { id: "low-revenue", label: "Low-revenue day", expect: "Open unpaid orders are cancelled.", href: "/dashboard/analytics", run: cancelActive },
  { id: "customer-invoice", label: "Customer outstanding invoice", expect: "A served bill is left unpaid.", href: "/dashboard/finance/receivable", run: (env) => orderAt(env, "SERVED") },
  { id: "partial-refund", label: "Partial refund", expect: "Half of a paid bill is refunded.", href: "/dashboard/payments", run: async (env) => {
    const order = await orderAt(env, "SERVED");
    const half = Number(order.totalAmount) / 2;
    const payment = { restaurantId: env.restaurantId, orderId: order.id, amount: half, totalPaid: half, method: "CARD" as const, provider: "MANUAL" as const, isTestMode: true };
    await prisma.payment.createMany({ data: [{ ...payment, status: "SUCCEEDED" }, { ...payment, status: "REFUNDED" }] });
  } },
  { id: "excess-wastage", label: "Excessive wastage", expect: "Costly stock is thrown away.", href: "/dashboard/inventory/wastage", run: (env) => drain(env, 5, 1.5, "WASTAGE") },
  { id: "loss-day", label: "Business loss day", expect: "Heavy wastage of costly stock.", href: "/dashboard/inventory", run: (env) => drain(env, 8, 1, "WASTAGE") },
  ...DELIVERY_SCENARIOS,
  ...FINANCE_SCENARIOS,
  ...POS_SCENARIOS,
  ...MARKETING_SCENARIOS,
  ...CARE_SCENARIOS,
  ...LOYALTY_SCENARIOS,
  ...NETWORK_SCENARIOS,
];
SCENARIOS.push(...analyticsScenarios({ drain, scenario: (id) => SCENARIOS.find((s) => s.id === id)!.run }));

export async function runScenario(restaurantId: string, id: string) {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) throw new AppError("Unknown scenario.", 400);
  return withLease(restaurantId, async () => {
    await scenario.run(await demoEnv(restaurantId));
    await appendLog(restaurantId, [{ text: `Scenario: ${scenario.label}`, href: scenario.href }]);
    return { label: scenario.label, expect: scenario.expect, href: scenario.href };
  });
}
