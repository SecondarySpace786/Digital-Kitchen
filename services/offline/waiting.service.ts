import "server-only";
import { prisma } from "@/lib/prisma";
import { offlineReady } from "./ready";

/** Cash that reached the server as an offline sale but is not booked, because someone still has to decide. */
export async function offlineCashWaiting(restaurantId: string) {
  if (!(await offlineReady())) return { count: 0, cash: 0 };
  const waiting = await prisma.offlineSale.aggregate({ where: { restaurantId, status: "REVIEW", cash: { gt: 0 } }, _count: true, _sum: { cash: true } });
  return { count: waiting._count, cash: Number(waiting._sum.cash ?? 0) };
}
