import { randomUUID } from "node:crypto";
import type { OrderStatus, OrderType, PaymentMethod } from "@prisma/client";
import { startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { roleAccess } from "@/lib/viewer";
import { ensureChart } from "@/services/finance/ledger.service";
import type { Actor } from "@/services/inventory/context";
import { createWorkspace } from "./fixture";

export const ZONE = "Asia/Karachi";
/** A moment on the restaurant's own clock. */
export const at = (day: string, hour = 13, minute = 0) => new Date(startOfDay(day, ZONE).getTime() + (hour * 60 + minute) * 60_000);

interface Line { dish: string; quantity?: number; price: number; combo?: boolean; cost?: number }
interface Sale {
  lines: Line[]; at: Date; status?: OrderStatus; type?: OrderType; discount?: number; tax?: number; service?: number; delivery?: number;
  method?: PaymentMethod; tip?: number; number?: string; customerId?: string; guestKey?: string; createdAt?: Date; unpaid?: boolean; tableId?: string;
}

/** A restaurant whose records are written directly, so every expected figure is known beforehand. */
export async function analyticsWorld(tag: string, options: { books?: boolean; startDate?: Date } = {}) {
  const { restaurant, owner: user } = await createWorkspace(prisma, `${tag}-${randomUUID().slice(0, 6)}`);
  const restaurantId = restaurant.id;
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { timezone: ZONE, currency: "PKR", openingTime: "12:00", closingTime: "02:00" } });
  const actorOf = (role: Parameters<typeof roleAccess>[0], userId = user.id): Actor => ({
    ...roleAccess(role), userId, email: "t@example.test", name: role, authMode: "traditional", restaurantId, restaurantSlug: restaurant.slug, restaurantName: restaurant.name,
  }) as Actor;
  await prisma.inventorySettings.upsert({ where: { restaurantId }, create: { restaurantId, enabled: true, enabledAt: new Date(0) }, update: { enabled: true } });
  const openBooks = async (startDate: Date | null = null) => {
    await prisma.financeSettings.upsert({ where: { restaurantId }, create: { restaurantId, activatedAt: new Date(), startDate }, update: { activatedAt: new Date(), startDate } });
    await ensureChart(prisma, restaurantId);
  };
  if (options.books) await openBooks(options.startDate);

  const category = await prisma.menuCategory.create({ data: { restaurantId, name: "Food" } });
  const dish = async (name: string, basePrice: number, extra: { createdAt?: Date; prepTimeMinutes?: number; categoryId?: string } = {}) =>
    (await prisma.menuItem.create({ data: { restaurantId, categoryId: category.id, name, basePrice, createdAt: new Date(0), ...extra } })).id;
  const ingredient = async (name: string, baseUnit: string, averageCost: number) =>
    (await prisma.ingredient.create({ data: { restaurantId, name, baseUnit, purchaseUnit: baseUnit, averageCost } })).id;
  const recipe = async (menuItemId: string, lines: { ingredientId: string; quantity: number; unit: string }[], packagingCost = 0) =>
    prisma.recipe.create({ data: { restaurantId, name: menuItemId, menuItemId, packagingCost, lines: { create: lines } } });
  const spare = await ingredient(`Mixed food ${tag}`, "g", 1);

  const move = (type: "CONSUMPTION" | "WASTAGE" | "PURCHASE" | "CORRECTION", quantity: number, cost: number, when: Date, ingredientId = spare, orderId?: string) =>
    prisma.stockMovement.create({ data: { restaurantId, ingredientId, type, quantity, cost, unitCost: quantity ? Math.abs(cost / quantity) : 0, createdAt: when, orderId } });

  let sequence = 0;
  const sell = async (sale: Sale) => {
    const subtotal = sale.lines.reduce((s, l) => s + l.price * (l.quantity ?? 1), 0);
    const { discount = 0, tax = 0, service = 0, delivery = 0, tip = 0, status = "COMPLETED" } = sale;
    const total = subtotal - discount + tax + service + delivery;
    const done = status === "SERVED" || status === "COMPLETED";
    const order = await prisma.order.create({
      data: {
        restaurantId, orderNumber: sale.number ?? `ORD-${tag}-${++sequence}`, orderType: sale.type ?? "TAKEAWAY", status, subtotal, discountAmount: discount, taxAmount: tax, serviceCharge: service, deliveryFee: delivery,
        totalAmount: total, tipAmount: tip, createdAt: sale.createdAt ?? sale.at, servedAt: done ? sale.at : null, completedAt: done ? sale.at : null, customerId: sale.customerId, guestKey: sale.guestKey, tableId: sale.tableId,
        items: { create: sale.lines.map((l) => ({ ...(l.combo ? { comboDealId: l.dish } : { menuItemId: l.dish }), nameSnapshot: l.dish, unitPrice: l.price, quantity: l.quantity ?? 1 })) },
        payments: sale.unpaid ? undefined : { create: { restaurantId, amount: total, tipAmount: tip, totalPaid: total + tip, method: sale.method ?? "CASH", status: "SUCCEEDED", createdAt: sale.at } },
      },
      include: { items: true, payments: true },
    });
    for (const [i, line] of sale.lines.entries()) {
      if (!line.cost || !done) continue;
      const item = order.items.find((x) => x.nameSnapshot === line.dish && Number(x.unitPrice) === line.price) ?? order.items[i];
      await prisma.orderStock.create({ data: { restaurantId, orderId: order.id, orderItemId: item.id, state: "CONSUMED", lines: [], cost: line.cost } });
      await move("CONSUMPTION", -line.cost, line.cost, sale.at, spare, order.id);
    }
    return order;
  };
  const refund = async (paymentId: string, when: Date) => { await prisma.$executeRaw`UPDATE "Payment" SET status = 'REFUNDED', "updatedAt" = ${when} WHERE id = ${paymentId}`; };
  const expense = (title: string, categoryCode: string, amount: number, date: Date, status: "APPROVED" | "PENDING_APPROVAL" | "REJECTED" = "APPROVED") =>
    prisma.expense.create({ data: { restaurantId, title, categoryCode, amount, date, status } });
  const customer = async (name: string) => (await prisma.customer.create({ data: { restaurantId, name, email: `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.invalid` } })).id;

  return { restaurantId, slug: restaurant.slug, userId: user.id, owner: actorOf("OWNER"), actorOf, openBooks, categoryId: category.id, dish, ingredient, recipe, move, sell, refund, expense, customer, spare };
}
export type AnalyticsWorld = Awaited<ReturnType<typeof analyticsWorld>>;

export async function removeAnalyticsWorlds(ids: string[]) {
  const where = { restaurantId: { in: ids } };
  await prisma.recipe.deleteMany({ where });
  await prisma.journalEntry.deleteMany({ where });
  await prisma.restaurant.deleteMany({ where: { id: { in: ids } } });
}
