import "server-only";
import { randomUUID } from "node:crypto";
import { monthOf } from "@/lib/analytics/targets";
import { sumMoney } from "@/lib/finance/money";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { salesRows } from "@/services/analytics/facts.service";
import { requireAnalytics } from "@/services/analytics/ready";
import { lockIngredients, receiveStock } from "@/services/inventory/stock.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { loyaltyReady } from "@/services/loyalty/ready";
import { leaveReview, type DemoEnv } from "./events";
import { addExpense } from "./finance-scenarios";
import { moveDemoDate } from "./move-date";
import { plainOrders, sellAgain, type Copy } from "./sales-copies";
import type { Scenario } from "./scenarios";

const DAY = 86_400_000;
const PKT = 5 * 3_600_000;
const HUB = "/dashboard/analytics";

/** Midnight in Pakistan, some days ago. */
const midnight = (daysAgo = 0) => { const local = Date.now() + PKT; return new Date(local - (local % DAY) - PKT - daysAgo * DAY); };
const every = <T>(items: T[], share: number) => items.filter((_, i) => Math.floor((i + 1) * share) > Math.floor(i * share));

/** Repeats orders of some days at the same clock time on other days. */
async function repeatDays(env: DemoEnv, from: number, to: number, share: number) {
  const orders = every(await plainOrders(env, midnight(from), midnight(to)), share);
  return sellAgain(env, orders.map((source) => ({ source, at: new Date(source.createdAt.getTime() + 60_000) })));
}

async function busyDay(env: DemoEnv) {
  const orders = (await plainOrders(env, midnight(28), midnight(0))).slice(-40);
  const start = midnight(0).getTime();
  const open = Math.max(start, Math.min(start + 10 * 3_600_000, Date.now() - 3_600_000));
  const copies: Copy[] = orders.map((source, i) => ({ source, at: new Date(open + ((Date.now() - open) * i) / orders.length) }));
  return sellAgain(env, copies);
}

/** The same weekday in the four weeks before gets twice its orders, so yesterday falls far behind. */
async function slowDay(env: DemoEnv) {
  const copies: Copy[] = [];
  for (const week of [1, 2, 3, 4]) {
    const from = 1 + week * 7;
    const orders = await plainOrders(env, midnight(from), midnight(from - 1), 40);
    for (const source of orders) for (const minutes of [1, 2]) copies.push({ source, at: new Date(source.createdAt.getTime() + minutes * 60_000) });
  }
  return sellAgain(env, copies);
}

/** Three much used ingredients arrive at a price one third higher. */
async function priceRise(env: DemoEnv) {
  const used = await prisma.recipeLine.groupBy({ by: ["ingredientId"], where: { recipe: { restaurantId: env.restaurantId } }, _count: true, orderBy: { _count: { ingredientId: "desc" } }, take: 3 });
  const supplier = await prisma.supplier.findFirst({ where: { restaurantId: env.restaurantId } });
  if (!used.length || !supplier) throw new AppError("There are no recipes to affect. Generate the demo data first.", 409);
  await prisma.$transaction(async (tx) => {
    const locked = await lockIngredients(tx, env.restaurantId, used.map((u) => u.ingredientId));
    const lines = [...locked.values()].map((ingredient) => ({ ingredient, quantity: Math.max(1, Math.ceil(Number(ingredient.minimumStock) * 2)), unitPrice: Math.round(Number(ingredient.averageCost) * 1.33 * 1e6) / 1e6 }));
    const total = Math.round(lines.reduce((sum, l) => sum + Math.round(l.quantity * l.unitPrice * 100), 0)) / 100;
    const order = await tx.purchaseOrder.create({ data: { restaurantId: env.restaurantId, supplierId: supplier.id, number: `PO-SIM-${randomUUID().slice(0, 6).toUpperCase()}`, status: "RECEIVED", total, dueAt: new Date(Date.now() + 14 * DAY), createdBy: env.viewer.name, approvedBy: env.viewer.name, notes: "Demo: higher prices" } });
    for (const { ingredient, quantity, unitPrice } of lines) {
      const item = await tx.purchaseOrderItem.create({ data: { purchaseOrderId: order.id, ingredientId: ingredient.id, quantity, unit: ingredient.baseUnit, unitFactor: 1, unitPrice, received: quantity } });
      await receiveStock(tx, ingredient, { type: "PURCHASE", quantity, unitCost: unitPrice, supplierId: supplier.id, purchaseItemId: item.id, purchaseOrderId: order.id, reason: "Goods received", userName: env.viewer.name });
    }
  }, { timeout: 30_000 });
}

async function manyRefunds(env: DemoEnv) {
  const orders = (await plainOrders(env, midnight(10), new Date())).slice(-8);
  if (!orders.length) throw new AppError("There are no paid orders to refund.", 409);
  const points = await loyaltyReady();
  await prisma.$transaction(async (tx) => {
    for (const { id, payments } of orders) {
      await tx.paymentRefund.createMany({ data: payments.map((p) => ({ restaurantId: env.restaurantId, paymentId: p.id, orderId: id, amount: p.amount, reason: "Demo: wrong dish served", createdBy: env.viewer.name })) });
      if (points) await syncOrderLoyalty(tx, id);
    }
  }, { timeout: 60_000 });
}

/** A goal that today's sales have just passed. */
async function reachTarget(env: DemoEnv) {
  await requireAnalytics();
  await busyDay(env);
  const start = midnight(0);
  const month = monthOf(new Date(start.getTime() + PKT).toISOString().slice(0, 10));
  const sold = await salesRows(env.restaurantId, { start: new Date(Date.parse(month.startDay) - PKT), end: new Date() }, "Asia/Karachi");
  const value = Math.floor(sumMoney(sold.map((r) => r.net)) * 0.8);
  if (value <= 0) throw new AppError("There are no sales this month yet.", 409);
  await prisma.businessTarget.create({ data: { restaurantId: env.restaurantId, name: "Monthly goal (demo)", metric: "NET_SALES", value, ...month, createdByName: env.viewer.name ?? "" } });
}

interface Shared {
  drain: (env: DemoEnv, count: number, keep: number, type?: "CORRECTION" | "WASTAGE") => Promise<void>;
  scenario: (id: string) => Scenario["run"];
}

export function analyticsScenarios({ drain, scenario }: Shared): Scenario[] {
  const control = (id: string, label: string, expect: string, href: string, run: Scenario["run"]): Scenario => ({ id: `analytics-${id}`, group: "Business analytics", label, expect, href: `${HUB}${href}`, run });
  return [
    control("busy-day", "Busy business day", "Up to 40 more paid orders today, with stock used.", "/sales?period=today", busyDay),
    control("slow-day", "Slow business day", "Yesterday sells far less than the same weekday before, and an alert says so.", "?tab=insights", slowDay),
    control("growth", "Sales growth", "The last seven days gain half as many orders again.", "/sales?tab=compare", (env) => repeatDays(env, 7, 0, 0.5)),
    control("decline", "Sales decline", "The week before gets more orders, so the last seven days look weak.", "/sales?tab=compare", (env) => repeatDays(env, 14, 7, 0.8)),
    control("price-rise", "Ingredient price increase", "Three much used ingredients arrive one third dearer.", "/operations?tab=suppliers", priceRise),
    control("shortage", "Inventory shortage", "Six ingredients fall below their minimum.", "/operations", (env) => drain(env, 6, 0.5)),
    control("wastage", "Food wastage", "Costly stock is thrown away and the waste alert reacts.", "/operations", (env) => drain(env, 5, 1.5, "WASTAGE")),
    control("refunds", "High refund activity", "Eight paid orders are refunded in full today.", "?tab=insights", manyRefunds),
    control("expense", "Large expense", "An approved repair of 250,000 lowers today's profit.", "/profit?tab=costs", (env) => addExpense(env, "6100", "Cold room replacement (demo)", "CoolTech", 250_000, 7, true)),
    control("campaign", "Marketing campaign", "A small campaign is approved and lands in the demo inbox.", "/customers?tab=campaigns", scenario("loyalty-campaign")),
    control("delay", "Delivery delay", "Three deliveries are past their promised time.", "/operations?tab=delivery", async (env) => { for (let i = 0; i < 3; i++) await scenario("late-delivery")(env); }),
    control("complaints", "Customer complaints", "Four unhappy guests leave a review with a complaint.", "/customers?tab=complaints", async (env) => {
      for (const text of ["The food was cold and late.", "We waited an hour for our order.", "One dish on the bill never came.", "The table was dirty."]) await leaveReview(env, 2, text);
    }),
    control("target", "Monthly target achievement", "Today's rush takes a new monthly sales goal past 100%.", "?tab=targets", reachTarget),
    control("next-day", "Advance demo date", "All records move back one day: yesterday is complete and today starts empty.", "?period=yesterday", (env) => moveDemoDate(env.restaurantId)),
  ];
}
