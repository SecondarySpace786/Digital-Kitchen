import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { allocate } from "@/lib/inventory/rules";
import { round } from "@/lib/inventory/units";
import { originOf } from "@/lib/order-id";
import { prisma } from "@/lib/prisma";
import { lockIngredients, receiveStock, stockOf } from "@/services/inventory/stock.service";
import { issueOrderNumbers } from "@/services/orders/order-number.service";
import type { DemoEnv } from "./events";

const MOST = 150;
const include = { items: true, payments: { where: { status: "SUCCEEDED" as const } } };
type Source = Prisma.OrderGetPayload<{ include: typeof include }>;
export interface Copy { source: Source; at: Date }

/** Ordinary paid orders: no delivery trip, discount or refund whose own records would be missing from a copy. */
export const plainOrders = (env: DemoEnv, from: Date, to: Date, take = MOST) =>
  prisma.order.findMany({
    where: {
      restaurantId: env.restaurantId, status: "COMPLETED", orderType: { not: "DELIVERY" }, discountAmount: 0, tipAmount: 0, createdAt: { gte: from, lt: to },
      payments: { some: { status: "SUCCEEDED" }, every: { status: "SUCCEEDED", refunds: { none: {} } } },
    },
    include, orderBy: { id: "asc" }, take,
  });

const localDay = (at: Date) => new Date(at.getTime() + 5 * 3_600_000).toISOString().slice(0, 10);

/** Uses up what the copied dishes need. Stock that would run out is topped up first, so nothing goes below zero. */
async function useStock(tx: Prisma.TransactionClient, env: DemoEnv, needs: Map<string, Map<string, { quantity: number; at: Date }>>) {
  const locked = await lockIngredients(tx, env.restaurantId, [...needs.keys()]);
  const cost = new Map<string, number>();
  const movements: Prisma.StockMovementCreateManyInput[] = [];
  for (const [ingredientId, days] of needs) {
    const ingredient = locked.get(ingredientId)!;
    const total = round([...days.values()].reduce((sum, d) => sum + d.quantity, 0));
    const { usable } = await stockOf(tx, ingredientId);
    const spare = usable - Number(ingredient.reserved);
    if (spare < total) await receiveStock(tx, ingredient, { type: "OPENING", quantity: Math.ceil(total - spare), reason: "Demo stock for simulated sales" });
    const { batches, onHand } = await stockOf(tx, ingredientId);
    for (const pick of allocate(batches.map((b) => ({ ...b, remaining: Number(b.remaining) })), total, new Date()).picks) {
      await tx.ingredientBatch.update({ where: { id: pick.id }, data: { remaining: { decrement: pick.quantity } } });
    }
    const unitCost = Number(ingredient.averageCost);
    cost.set(ingredientId, unitCost);
    let balance = onHand;
    for (const { quantity, at } of days.values()) {
      balance = round(balance - quantity);
      movements.push({ restaurantId: env.restaurantId, ingredientId, type: "CONSUMPTION", quantity: -round(quantity), balanceAfter: balance, unitCost, cost: round(quantity * unitCost, 2), reason: "Simulated sales", userName: env.viewer.name, createdAt: at });
    }
  }
  await tx.stockMovement.createMany({ data: movements });
  return cost;
}

/** Sells the same orders again at other times: with payment, stock use and visits, as if they really happened. */
export async function sellAgain(env: DemoEnv, copies: Copy[]) {
  if (!copies.length) throw new AppError("There are no finished orders to repeat. Generate the demo data first.", 409);
  const { restaurantId } = env;
  const now = Date.now();
  const orders: Prisma.OrderCreateManyInput[] = [], items: Prisma.OrderItemCreateManyInput[] = [], payments: Prisma.PaymentCreateManyInput[] = [];
  const stockOfItem = new Map((await prisma.orderStock.findMany({ where: { restaurantId, orderId: { in: [...new Set(copies.map((c) => c.source.id))] }, state: "CONSUMED" } })).map((s) => [s.orderItemId, s.lines as { ingredientId: string; quantity: number }[]]));
  const used: { orderId: string; orderItemId: string; lines: { ingredientId: string; quantity: number }[]; at: Date }[] = [];
  const needs = new Map<string, Map<string, { quantity: number; at: Date }>>();
  const visits = new Map<string, number>();

  for (const { source, at } of copies) {
    const id = `${originOf(source.id)}${randomUUID()}`;
    const moved = (date: Date | null) => (date ? new Date(Math.min(now, date.getTime() - source.createdAt.getTime() + at.getTime())) : null);
    const { items: sold, payments: paid, ...order } = source;
    orders.push({ ...order, id, diningSessionId: null, guestKey: null, createdAt: at, updatedAt: at, approvedAt: moved(order.approvedAt), readyAt: moved(order.readyAt), servedAt: moved(order.servedAt), completedAt: moved(order.completedAt) } as Prisma.OrderCreateManyInput);
    if (order.customerId) visits.set(order.customerId, (visits.get(order.customerId) ?? 0) + 1);
    for (const item of sold) {
      const itemId = randomUUID();
      items.push({ ...item, id: itemId, orderId: id, createdAt: at, startedAt: moved(item.startedAt), readyAt: moved(item.readyAt), selectedVariant: item.selectedVariant ?? Prisma.JsonNull, selectedModifiers: item.selectedModifiers ?? Prisma.JsonNull });
      const lines = stockOfItem.get(item.id);
      if (!lines) continue;
      used.push({ orderId: id, orderItemId: itemId, lines, at });
      for (const { ingredientId, quantity } of lines) {
        const days = needs.get(ingredientId) ?? new Map<string, { quantity: number; at: Date }>();
        const day = days.get(localDay(at)) ?? { quantity: 0, at };
        needs.set(ingredientId, days.set(localDay(at), { quantity: day.quantity + quantity, at: day.at }));
      }
    }
    payments.push(...paid.map((p) => ({ ...p, id: randomUUID(), orderId: id, createdAt: moved(p.createdAt)!, updatedAt: at, providerEventId: null, providerReference: null, receiptSentAt: null })));
  }

  await prisma.$transaction(async (tx) => {
    const cost = await useStock(tx, env, needs);
    const numbers = await issueOrderNumbers(tx, restaurantId, orders.map((o) => o.id!));
    await tx.order.createMany({ data: orders.map((order, i) => ({ ...order, orderNumber: numbers[i] })) });
    await tx.orderItem.createMany({ data: items });
    await tx.payment.createMany({ data: payments });
    await tx.orderStock.createMany({ data: used.map(({ at, ...u }) => ({ ...u, restaurantId, state: "CONSUMED" as const, cost: round(u.lines.reduce((sum, l) => sum + l.quantity * (cost.get(l.ingredientId) ?? 0), 0), 2), createdAt: at })) });
    for (const [id, extra] of visits) await tx.customer.update({ where: { id }, data: { totalVisits: { increment: extra } } });
  }, { timeout: 90_000, maxWait: 15_000 });
  return orders.length;
}
