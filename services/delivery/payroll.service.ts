import "server-only";
import { prisma } from "@/lib/prisma";
import { deliveryReady } from "./ready";

/** Riders' own salary and the delivery pay that payroll, not a settlement, pays out. */
export async function riderPayroll(restaurantId: string, since: Date) {
  const pay = new Map<string, { salary: number; earnings: number }>();
  if (!(await deliveryReady())) return pay;
  const [profiles, earnings] = await Promise.all([
    prisma.riderProfile.findMany({ where: { restaurantId, userId: { not: null } }, select: { userId: true, riderId: true, payModel: true, monthlySalary: true } }),
    prisma.riderEarning.groupBy({ by: ["riderId"], where: { restaurantId, status: "PAYROLL", createdAt: { gte: since } }, _sum: { amount: true } }),
  ]);
  for (const p of profiles) {
    pay.set(p.userId!, { salary: ["SALARY", "HYBRID"].includes(p.payModel) ? Number(p.monthlySalary) : 0, earnings: Number(earnings.find((e) => e.riderId === p.riderId)?._sum.amount ?? 0) });
  }
  return pay;
}
