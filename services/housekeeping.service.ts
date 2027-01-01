import "server-only";
import { prisma } from "@/lib/prisma";

const KEPT_MS = 2 * 86_400_000;

/** Removes request keys and limits that no longer have a use. Neither holds restaurant data. */
export async function clearOldRequests(now = new Date()) {
  try {
    const [keys, limits] = await Promise.all([
      prisma.requestKey.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEPT_MS) } } }),
      prisma.rateLimit.deleteMany({ where: { resetAt: { lt: now } } }),
    ]);
    return { keys: keys.count, limits: limits.count };
  } catch (error) {
    // The tables come with prisma/phase09_5.sql, which may not have been run yet.
    if ((error as { code?: string }).code === "P2021") return null;
    throw error;
  }
}
