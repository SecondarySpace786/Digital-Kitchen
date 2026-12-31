import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { deliveryReady } from "./ready";

/** Leaves out orders scheduled for later that the kitchen must not start yet. */
export async function notHeld(now = new Date()): Promise<Prisma.OrderWhereInput> {
  if (!(await deliveryReady())) return {};
  return { NOT: { delivery: { job: { releaseAt: { gt: now }, releasedAt: null } } } };
}

/** When each order scheduled for later may enter the kitchen, by order id. */
export async function heldOrders(restaurantId: string, now = new Date()): Promise<Map<string, string>> {
  if (!(await deliveryReady())) return new Map();
  const jobs = await prisma.deliveryJob.findMany({ where: { restaurantId, releaseAt: { gt: now }, releasedAt: null }, select: { releaseAt: true, delivery: { select: { orderId: true } } } });
  return new Map(jobs.map((j) => [j.delivery.orderId, j.releaseAt!.toISOString()]));
}
