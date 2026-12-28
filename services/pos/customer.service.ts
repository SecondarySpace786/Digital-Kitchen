import "server-only";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { PosActor } from "./context";

export async function createCustomer(actor: PosActor, input: { name: string; phone: string; email: string }) {
  const restaurantId = actor.restaurantId;
  const existing = await prisma.customer.findFirst({
    where: { restaurantId, OR: [{ phone: input.phone }, ...(input.email ? [{ email: input.email }] : [])] },
  });
  if (existing) throw new ConflictError(`${existing.name ?? "A customer"} already has this phone or email.`);
  return prisma.customer.create({
    data: { restaurantId, name: input.name, phone: input.phone, email: input.email || null },
    select: { id: true, name: true, phone: true, email: true, loyaltyPoints: true, totalVisits: true },
  });
}
