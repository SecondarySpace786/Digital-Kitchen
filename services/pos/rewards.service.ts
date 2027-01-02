import "server-only";
import { AppError, NotFoundError } from "@/lib/errors";
import { posTotals } from "@/lib/pos/totals";
import { prisma } from "@/lib/prisma";
import type { PosDraft } from "@/lib/validations/pos";
import { priceBenefits, priceCart } from "@/services/loyalty/checkout.service";
import { openLedger, readProgram } from "@/services/loyalty/ledger.service";
import { requireLoyalty } from "@/services/loyalty/ready";
import { claimReward, rewardProblem } from "@/services/loyalty/voucher.service";
import { usableVouchers, walletOf } from "@/services/loyalty/wallet.service";
import { assertCan, type PosActor } from "./context";
import { deliveryCharge } from "./order.service";

/** What a chosen customer can use at the till. */
export async function getWallet(actor: PosActor, customerId: string) {
  await requireLoyalty();
  const { restaurantId } = actor;
  const now = new Date();
  const shared = await walletOf(prisma, customerId);
  const [customer, settings, rewards, vouchers, taken] = await Promise.all([
    prisma.customer.findFirst({ where: { id: customerId, restaurantId }, select: { name: true, loyaltyPoints: true, membership: true } }),
    readProgram(prisma, restaurantId),
    prisma.loyaltyReward.findMany({ where: { restaurantId, isActive: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, orderBy: [{ points: "asc" }, { name: "asc" }] }),
    prisma.voucher.findMany({ where: { AND: [usableVouchers(customerId, shared), { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }], status: "ACTIVE" }, orderBy: { createdAt: "asc" } }),
    prisma.voucher.groupBy({ by: ["sourceId"], where: { restaurantId, customerId, source: "REWARD", status: { in: ["ACTIVE", "HELD", "USED"] } }, _count: true }),
  ]);
  if (!customer) throw new NotFoundError("Customer not found.");
  const { membership: member } = customer;
  const points = customer.loyaltyPoints + shared.elsewhere;
  const level = member?.levelId ? await prisma.membershipLevel.findFirst({ where: { id: member.levelId, isActive: true }, select: { name: true } }) : null;
  return {
    name: customer.name, points, number: member?.number ?? null, level: level?.name ?? null, paused: member?.status === "SUSPENDED",
    redeem: { pointValue: settings.redeem.pointValue, minPoints: settings.redeem.minPoints },
    vouchers: vouchers.map((v) => ({ id: v.id, name: v.name, source: v.source, minOrder: Number(v.minOrder), expiresAt: v.expiresAt })),
    rewards: rewards.map((r) => ({
      id: r.id, name: r.name, points: r.points,
      problem: rewardProblem(r, { levelId: member?.levelId ?? null, balance: points, taken: taken.find((t) => t.sourceId === r.id)?._count ?? 0, now }),
    })),
  };
}
export type Wallet = Awaited<ReturnType<typeof getWallet>>;

export async function claimAtTill(actor: PosActor, input: { customerId: string; rewardId: string; requestId: string }) {
  await requireLoyalty();
  assertCan(actor, "customers.loyalty", "payments.discount");
  const { restaurantId } = actor;
  const voucher = await prisma.$transaction(async (tx) => {
    await openLedger(tx, restaurantId);
    return claimReward(tx, { restaurantId, ...input, actor: { id: actor.userId, name: actor.name ?? "Staff" } });
  }, { timeout: 20_000, maxWait: 10_000 });
  return { id: voucher.id };
}

/** The bill as it would be right now, with every offer worked out by the same code that places the order. */
export async function quoteCart(actor: PosActor, draft: PosDraft) {
  const { restaurantId } = actor;
  const customerId = draft.customerId ?? null;
  if (customerId && !(await prisma.customer.count({ where: { id: customerId, restaurantId } }))) throw new NotFoundError("Customer not found.");
  const restaurant = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  const { lines } = await priceCart(prisma, restaurantId, customerId, draft.voucherIds, draft.items);
  const { subtotal } = posTotals({ lines, taxRate: 0, serviceRate: 0 });
  // A delivery below the minimum still shows its price; placing it explains the minimum.
  const { fee, problem } = draft.orderType === "DELIVERY" ? await deliveryCharge(prisma, restaurantId, subtotal, draft).then((d) => ({ fee: d.fee, problem: "" }), (error) => { if (error instanceof AppError) return { fee: 0, problem: error.message }; throw error; }) : { fee: 0, problem: "" };
  const result = await priceBenefits(prisma, { restaurantId, timezone: restaurant.timezone, channel: draft.orderType, customerId, lines, deliveryFee: fee, choice: draft });
  const dish = (extra: (typeof lines)[number]) => ({ name: extra.nameSnapshot, quantity: extra.quantity, unitPrice: extra.unitPrice });
  return { benefits: result.benefits, discount: result.discount, deliveryFee: result.deliveryFee, deliveryProblem: problem, problems: result.problems, freeDishes: lines.slice(draft.items.length).map(dish) };
}
export type PosQuote = Awaited<ReturnType<typeof quoteCart>>;
