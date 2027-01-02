import "server-only";
import { Prisma } from "@prisma/client";
import { sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { organizationReady } from "@/services/organization/ready";
import { deliveryReady } from "./ready";

/** In the history of a move between branches: the rider record that somebody had before. */
export const FORMER_RIDER = "formerRiderId";

/** Rider records that these people had in other branches. */
async function formerRiders(userIds: string[]) {
  if (!userIds.length || !(await organizationReady())) return [];
  const moves = await prisma.organizationEvent.findMany({ where: { kind: "STAFF", refId: { in: userIds }, details: { path: [FORMER_RIDER], not: Prisma.AnyNull } }, select: { refId: true, details: true } });
  return [...new Map(moves.map((m) => { const riderId = String((m.details as Record<string, unknown>)[FORMER_RIDER]); return [riderId, { userId: m.refId!, riderId }]; })).values()];
}

/** Riders' own salary and the delivery pay that payroll, not a settlement, pays out. Pay earned in a former branch comes along. */
export async function riderPayroll(restaurantId: string, since: Date) {
  const pay = new Map<string, { salary: number; earnings: number }>();
  if (!(await deliveryReady())) return pay;
  const profiles = await prisma.riderProfile.findMany({ where: { restaurantId, userId: { not: null } }, select: { userId: true, riderId: true, payModel: true, monthlySalary: true } });
  const former = await formerRiders(profiles.map((p) => p.userId!));
  const earnings = await prisma.riderEarning.groupBy({ by: ["riderId"], where: { riderId: { in: [...profiles, ...former].map((r) => r.riderId) }, status: "PAYROLL", createdAt: { gte: since } }, _sum: { amount: true } });
  for (const p of profiles) {
    pay.set(p.userId!, { salary: ["SALARY", "HYBRID"].includes(p.payModel) ? Number(p.monthlySalary) : 0, earnings: sumMoney(earnings.filter((e) => e.riderId === p.riderId || former.some((f) => f.userId === p.userId && f.riderId === e.riderId)).map((e) => Number(e._sum.amount ?? 0))) });
  }
  return pay;
}
