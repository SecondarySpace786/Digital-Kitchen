import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { programSchema } from "@/lib/loyalty/program";
import { NO_REWARDS, type PosDraft, type SubmitInput } from "@/lib/validations/pos";
import { roleAccess } from "@/lib/viewer";
import { ensureOpen, readProgram } from "@/services/loyalty/ledger.service";
import { updateOrderStatus } from "@/services/operations.service";
import type { PosActor } from "@/services/pos/context";
import { submitSale } from "@/services/pos/sale.service";
import { createWorkspace } from "./fixture";

type Program = Parameters<typeof programSchema.parse>[0];

/** A restaurant with one dish of any price, for testing points and offers through the real till. */
export async function loyaltyWorld(tag: string, options: { taxRate?: number; serviceChargeRate?: number; program?: Program } = {}) {
  const { restaurant, owner: user } = await createWorkspace(prisma, `${tag}-${randomUUID().slice(0, 6)}`);
  const restaurantId = restaurant.id;
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { taxRate: options.taxRate ?? 0, serviceChargeRate: options.serviceChargeRate ?? 0 } });
  const actorOf = (role: "OWNER" | "MANAGER" | "CASHIER" | "WAITER", userId = user.id): PosActor => ({
    ...roleAccess(role), userId, email: "t@example.test", name: role, authMode: "traditional", restaurantId, restaurantSlug: restaurant.slug, restaurantName: restaurant.name,
  });
  const owner = actorOf("OWNER");
  const station = await prisma.kitchenStation.findFirstOrThrow({ where: { restaurantId } });
  const category = await prisma.menuCategory.create({ data: { restaurantId, name: "Food" } });
  const dish = async (name: string, basePrice: number) => (await prisma.menuItem.create({ data: { restaurantId, categoryId: category.id, kitchenStationId: station.id, name, basePrice } })).id;
  const customer = async (name: string) => (await prisma.customer.create({ data: { restaurantId, name, email: `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.invalid`, phone: `+92000${Math.floor(1e6 + Math.random() * 8e6)}` } })).id;
  const program = async (settings: Program) => { await ensureOpen(restaurantId); await prisma.loyaltyProgram.update({ where: { restaurantId }, data: { settings: programSchema.parse(settings) } }); };
  await program(options.program ?? { earn: { mode: "SPEND" } });

  const draft = (items: PosDraft["items"], extra: Partial<PosDraft> = {}): PosDraft => ({
    orderType: "TAKEAWAY", guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, identityChecked: true, notes: "", items, ...extra,
  });
  const send = (input: Partial<SubmitInput>) => submitSale(owner, { action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [], cashReceived: 0, ...input });
  const read = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { items: true, payments: true, benefits: true } });
  const place = async (customerId: string | null, items: PosDraft["items"], extra: Partial<PosDraft> = {}) => read((await send({ draft: draft(items, { ...(customerId ? { customerId } : {}), ...extra }) })).orderIds[0]);
  const pay = async (orderId: string) => { const { totalAmount } = await read(orderId); if (Number(totalAmount)) await send({ orderIds: [orderId], tenders: [{ method: "CASH", amount: Number(totalAmount) }] }); };
  const cook = async (orderId: string) => { for (const status of ["PREPARING", "READY", "SERVED"] as const) await updateOrderStatus(owner, orderId, status); };
  const finish = async (orderId: string) => { await pay(orderId); await cook(orderId); return read(orderId); };
  const points = async (customerId: string) => (await prisma.customer.findUniqueOrThrow({ where: { id: customerId } })).loyaltyPoints;
  /** One finished order for an exact amount of food. */
  const buy = async (customerId: string, amount: number, extra: Partial<PosDraft> = {}) => finish((await place(customerId, [{ menuItemId: await dish(`Dish ${randomUUID().slice(0, 5)}`, amount), quantity: 1, modifierIds: [] }], extra)).id);
  return { restaurantId, slug: restaurant.slug, userId: user.id, owner, actorOf, categoryId: category.id, dish, customer, program, settings: () => readProgram(prisma, restaurantId), draft, send, read, place, pay, cook, finish, points, buy };
}
export type LoyaltyWorld = Awaited<ReturnType<typeof loyaltyWorld>>;

export const one = (menuItemId: string, quantity = 1) => ({ menuItemId, quantity, modifierIds: [] });

export async function removeWorlds(ids: string[]) {
  const where = { restaurantId: { in: ids } };
  await prisma.recipe.deleteMany({ where });
  await prisma.journalEntry.deleteMany({ where });
  await prisma.restaurant.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
}
