import "server-only";
import type { Prisma } from "@prisma/client";
import { audiencesOf, type Audience } from "@/lib/cx/attention";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";

type Db = Prisma.TransactionClient;

export interface NewAlert {
  /** One alert exists per key, however many times it is raised. */
  key: string;
  audience: Audience[];
  userId?: string | null;
  severity?: "urgent" | "warning" | "success";
  title: string;
  message: string;
  href: string;
  complaintId?: string;
  contextId?: string;
}

export async function raiseAlerts(restaurantId: string, alerts: NewAlert[], db: Db = prisma) {
  if (!alerts.length) return 0;
  const { count } = await db.staffAlert.createMany({
    data: alerts.map(({ key, severity = "warning", ...alert }) => ({ ...alert, severity, dedupeKey: key, restaurantId })),
    skipDuplicates: true,
  });
  return count;
}

export async function endAlerts(restaurantId: string, where: { complaintId?: string; contextId?: string }, db: Db = prisma) {
  await db.staffAlert.updateMany({ where: { restaurantId, endedAt: null, ...where }, data: { endedAt: new Date() } });
}

const mine = (viewer: TenantSession & { restaurantId: string }): Prisma.StaffAlertWhereInput => ({
  restaurantId: viewer.restaurantId,
  audience: { hasSome: audiencesOf(viewer) },
  OR: [{ userId: null }, { userId: viewer.userId }],
});

export async function listAlerts(viewer: TenantSession & { restaurantId: string }) {
  return prisma.staffAlert.findMany({
    where: { ...mine(viewer), endedAt: null, NOT: { readBy: { has: viewer.userId } } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, title: true, message: true, href: true, severity: true, createdAt: true },
  });
}

export async function markAlertRead(viewer: TenantSession & { restaurantId: string }, id: string) {
  await prisma.staffAlert.updateMany({
    where: { id, ...mine(viewer), NOT: { readBy: { has: viewer.userId } } },
    data: { readBy: { push: viewer.userId } },
  });
}
