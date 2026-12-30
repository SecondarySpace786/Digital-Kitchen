import "server-only";
import { ACCOUNT } from "@/lib/finance/accounts";
import { sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { loyaltyReady } from "@/services/loyalty/ready";

export const DISCOUNT_GROUPS = { promotion: "Promotions and loyalty", recovery: "Service recovery", staff: "Given by staff", other: "Without a recorded reason" } as const;
type Group = keyof typeof DISCOUNT_GROUPS;

const KIND_LABELS: Record<string, string> = { HAPPY_HOUR: "Happy hour", LEVEL: "Membership level", COUPON: "Coupon", VOUCHER: "Reward", POINTS: "Points as payment", STAFF: "Given by staff" };

export interface DiscountPart { orderId: string; kind: string; group: Group; label: string; amount: number; delivery: number }

/** What each discount on these orders was for. An apology is never counted as a promotion. */
export async function discountParts(orderIds: string[]): Promise<DiscountPart[]> {
  if (!orderIds.length || !(await loyaltyReady())) return [];
  const rows = await prisma.orderBenefit.findMany({ where: { orderId: { in: orderIds }, status: { not: "RELEASED" } }, orderBy: { createdAt: "asc" } });
  const apologies = new Set((await prisma.voucher.findMany({ where: { id: { in: rows.filter((r) => r.kind === "VOUCHER").map((r) => r.refId) }, source: "RECOVERY" }, select: { id: true } })).map((v) => v.id));
  return rows.map((r) => {
    const group: Group = apologies.has(r.refId) ? "recovery" : r.kind === "STAFF" ? "staff" : "promotion";
    return { orderId: r.orderId, kind: group === "recovery" ? "Service recovery" : (KIND_LABELS[r.kind] ?? r.kind), group, label: r.label, amount: Number(r.amount), delivery: Number(r.delivery) };
  });
}

/** Splits the discounts that are in the books for a period. The four parts always add up to the total. */
export async function splitDiscounts(restaurantId: string, period: { gte: Date; lt: Date }): Promise<Record<Group, number>> {
  const lines = await prisma.journalLine.findMany({
    where: { account: { code: ACCOUNT.discounts }, entry: { restaurantId, date: period } }, select: { debit: true, credit: true, entry: { select: { sourceType: true, sourceId: true } } },
  });
  const net = (list: typeof lines) => sumMoney(list.flatMap((l) => [l.debit, -Number(l.credit)]));
  const late = net(lines.filter((l) => l.entry.sourceType === "RECOVERY_DISCOUNT"));
  const sales = lines.filter((l) => l.entry.sourceType === "ORDER" && Number(l.debit) > 0);
  const parts = await discountParts(sales.flatMap((l) => l.entry.sourceId ?? []));
  const of = (group: Group) => sumMoney(parts.filter((p) => p.group === group).map((p) => p.amount));
  const [promotion, recovery, staff] = [of("promotion"), sumMoney([of("recovery"), late]), of("staff")];
  return { promotion, recovery, staff, other: sumMoney([net(lines), -promotion, -recovery, -staff]) };
}
