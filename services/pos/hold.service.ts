import "server-only";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { can } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import type { PosDraft } from "@/lib/validations/pos";
import { staffId, type PosActor } from "./context";
import { isMissingTable, setupNeeded } from "./settings.service";

/**
 * A held cart is only a saved draft. It is deliberately not an Order, so it never
 * reaches the kitchen, stock, bills or the accounts.
 */
export async function listHolds(restaurantId: string) {
  try {
    const rows = await prisma.posHeldOrder.findMany({ where: { restaurantId }, orderBy: { updatedAt: "desc" }, take: 100 });
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      total: Number(row.total),
      draft: row.payload as unknown as PosDraft,
      by: row.createdByName,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
}

export async function saveHold(actor: PosActor, input: { holdId?: string | null; reference: string; total: number; draft: PosDraft }) {
  const data = {
    reference: input.reference || input.draft.guestName || "Held order",
    total: input.total,
    payload: input.draft,
  };
  try {
    if (input.holdId) {
      const updated = await prisma.posHeldOrder.updateMany({ where: { id: input.holdId, restaurantId: actor.restaurantId }, data });
      if (!updated.count) throw new ConflictError("This held order was already completed or removed.");
      return { id: input.holdId };
    }
    const created = await prisma.posHeldOrder.create({
      data: { ...data, restaurantId: actor.restaurantId, createdById: await staffId(actor), createdByName: actor.name },
      select: { id: true },
    });
    return created;
  } catch (error) {
    throw isMissingTable(error) ? setupNeeded() : error;
  }
}

export async function discardHold(actor: PosActor, holdId: string) {
  const hold = await prisma.posHeldOrder.findFirst({ where: { id: holdId, restaurantId: actor.restaurantId } });
  if (!hold) throw new NotFoundError("Held order not found.");
  if (hold.createdById && hold.createdById !== actor.userId && !can(actor, "orders.cancel")) {
    throw new ForbiddenError("Only the person who held this order, or a supervisor, can remove it.");
  }
  await prisma.posHeldOrder.deleteMany({ where: { id: hold.id } });
}
