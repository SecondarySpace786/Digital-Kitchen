import "server-only";
import type { Prisma } from "@prisma/client";
import { asRecord, parseComplaintSettings } from "@/lib/cx/complaint-settings";
import { parseCxSettings } from "@/lib/cx/settings";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient;

export async function readExperience(restaurantId: string, db: Db = prisma) {
  const row = await db.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { alertThresholds: true } });
  return { cx: parseCxSettings(row.alertThresholds), complaints: parseComplaintSettings(row.alertThresholds) };
}

/** Changes one part of the shared settings column without disturbing the others. */
export async function mergeThresholds(tx: Db, restaurantId: string, change: (saved: Record<string, unknown>) => object) {
  await tx.$queryRaw`SELECT "id" FROM "Restaurant" WHERE "id" = ${restaurantId} FOR UPDATE`;
  const { alertThresholds } = await tx.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { alertThresholds: true } });
  const saved = asRecord(alertThresholds);
  await tx.restaurant.update({
    where: { id: restaurantId },
    data: { alertThresholds: { ...saved, ...change(saved) } as Prisma.InputJsonValue },
  });
}
