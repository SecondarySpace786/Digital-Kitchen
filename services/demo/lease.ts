import "server-only";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const FREE = new Date(0);

/**
 * One writer per demo workspace at a time, so a reset, a generation and a
 * simulator step never overlap. Held in the database, so it works across servers.
 */
export async function claimLease(restaurantId: string, ttlMs: number, extra: object = {}, where: object = {}) {
  const { count } = await prisma.demoWorkspace.updateMany({
    where: { restaurantId, busyUntil: { lt: new Date() }, ...where },
    data: { busyUntil: new Date(Date.now() + ttlMs), ...extra },
  });
  return count === 1;
}

export const releaseLease = (restaurantId: string) =>
  prisma.demoWorkspace.updateMany({ where: { restaurantId }, data: { busyUntil: FREE } });

export async function withLease<T>(restaurantId: string, work: () => Promise<T>, ttlMs = 300_000, waitMs = 35_000): Promise<T> {
  const deadline = Date.now() + waitMs;
  while (!(await claimLease(restaurantId, ttlMs))) {
    if (Date.now() > deadline) throw new ConflictError("Another demo operation is still running. Try again shortly.");
    await pause(250);
  }
  try {
    return await work();
  } finally {
    await releaseLease(restaurantId);
  }
}
