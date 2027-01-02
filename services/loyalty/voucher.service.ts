import "server-only";
import type { LoyaltyReward, Prisma, Voucher } from "@prisma/client";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import type { BenefitConfig, BenefitType } from "@/lib/loyalty/benefits";
import { prisma } from "@/lib/prisma";
import { holdPoints, lockCustomer, returnHold, SYSTEM, type Actor, type Tx } from "./ledger.service";
import { enroll } from "./membership.service";
import { gather } from "./wallet.service";

const DAY = 86_400_000;
export const VOUCHER_SOURCES = {
  REWARD: "Reward Store", STAMP: "Stamp card", BIRTHDAY: "Birthday", ANNIVERSARY: "Anniversary", REFERRAL: "Referral", AUTOMATION: "Automation", STAFF: "From our team", RECOVERY: "With our apologies", ORGANIZATION: "From head office",
} as const;
export type VoucherSource = keyof typeof VOUCHER_SOURCES;

export interface NewVoucher {
  restaurantId: string;
  customerId: string;
  key: string;
  source: VoucherSource;
  sourceId?: string | null;
  name: string;
  type: BenefitType;
  config: BenefitConfig;
  points?: number;
  minOrder?: number;
  channels?: string[];
  validDays?: number | null;
  actor?: Actor;
}

/** Gives a customer one voucher per reason. Asking again returns the first one. */
export async function issueVoucher(tx: Tx, input: NewVoucher): Promise<{ voucher: Voucher; isNew: boolean }> {
  const { actor, validDays, config, ...data } = input;
  const where = { restaurantId_key: { restaurantId: input.restaurantId, key: input.key } };
  const { count } = await tx.voucher.createMany({
    data: [{ ...data, config: config as Prisma.InputJsonValue, issuedByName: actor?.name ?? SYSTEM.name, expiresAt: validDays ? new Date(Date.now() + validDays * DAY) : null }],
    skipDuplicates: true,
  });
  return { voucher: await tx.voucher.findUniqueOrThrow({ where }), isNew: count > 0 };
}

export const rewardVoucher = (reward: LoyaltyReward) => ({
  name: reward.name, type: reward.type as BenefitType, config: reward.config as BenefitConfig, minOrder: Number(reward.minOrder), channels: reward.channels, validDays: reward.validDays, sourceId: reward.id,
});

/** Why a customer cannot have a reward now. Null means they can. */
export function rewardProblem(reward: LoyaltyReward, context: { levelId: string | null; balance: number; taken: number; now?: Date }): string | null {
  const now = context.now ?? new Date();
  if (!reward.isActive) return "This reward is not available.";
  if (reward.startsAt && now < reward.startsAt) return "This reward is not available yet.";
  if (reward.endsAt && now >= reward.endsAt) return "This reward has ended.";
  const levels = reward.levelIds as string[];
  if (levels.length && !levels.includes(context.levelId ?? "")) return "This reward is for selected membership levels.";
  if (reward.quantity !== null && reward.claimed >= reward.quantity) return "This reward has run out.";
  if (reward.perCustomer !== null && context.taken >= reward.perCustomer) return "You have already had this reward.";
  if (context.balance < reward.points) return `You need ${reward.points - context.balance} more points.`;
  return null;
}

const COUNTED = { status: { in: ["ACTIVE", "HELD", "USED"] } };

/** Swaps points for a reward. The points are set aside until the reward is used, and come back if it never is. */
export async function claimReward(tx: Tx, input: { restaurantId: string; customerId: string; rewardId: string; requestId: string; actor?: Actor; free?: boolean }) {
  const { restaurantId, customerId, rewardId } = input;
  const key = `claim:${customerId}:${input.requestId}`;
  const wanted = input.free ? null : await tx.loyaltyReward.findFirst({ where: { id: rewardId, restaurantId }, select: { points: true } });
  // A repeated request finds its voucher below and must not move points again.
  if (wanted?.points && !(await tx.voucher.count({ where: { restaurantId, key } }))) await gather(tx, restaurantId, customerId, { points: wanted.points });
  const member = await enroll(tx, restaurantId, customerId, "REWARD");
  const customer = await lockCustomer(tx, restaurantId, customerId);
  const repeated = await tx.voucher.findUnique({ where: { restaurantId_key: { restaurantId, key } } });
  if (repeated) return repeated;
  // Always the customer first and then the reward, so two buyers of the last one cannot block each other.
  await tx.$queryRaw`SELECT id FROM "LoyaltyReward" WHERE id = ${rewardId} AND "restaurantId" = ${restaurantId} FOR UPDATE`;
  const reward = await tx.loyaltyReward.findFirst({ where: { id: rewardId, restaurantId } });
  if (!reward) throw new NotFoundError("Reward not found.");
  if (member.status !== "ACTIVE") throw new AppError("This membership is paused. Please ask our staff.", 403, "MEMBERSHIP_SUSPENDED");
  const taken = await tx.voucher.count({ where: { restaurantId, customerId, sourceId: rewardId, ...COUNTED } });
  const problem = rewardProblem(reward, { levelId: member.levelId, balance: input.free ? Infinity : customer.loyaltyPoints, taken });
  if (problem) throw new ConflictError(problem);
  const points = input.free ? 0 : reward.points;
  const { voucher } = await issueVoucher(tx, { ...rewardVoucher(reward), restaurantId, customerId, key, source: input.free ? "STAFF" : "REWARD", points, actor: input.actor });
  if (points) await holdPoints(tx, holdFor(voucher), points);
  await tx.loyaltyReward.update({ where: { id: rewardId }, data: { claimed: { increment: 1 } } });
  return voucher;
}

/** Sources whose vouchers come from the Reward Store and count against its stock. */
const FROM_STORE = ["REWARD", "STAFF", "AUTOMATION", "BIRTHDAY", "ANNIVERSARY"];

/** Gives a Reward Store reward without points, once per key. */
export async function grantReward(tx: Tx, input: { restaurantId: string; customerId: string; rewardId: string; key: string; source: VoucherSource; validDays?: number }) {
  const { restaurantId, customerId, rewardId, key, source } = input;
  await lockCustomer(tx, restaurantId, customerId);
  const known = await tx.voucher.findUnique({ where: { restaurantId_key: { restaurantId, key } } });
  if (known) return known;
  await tx.$queryRaw`SELECT id FROM "LoyaltyReward" WHERE id = ${rewardId} AND "restaurantId" = ${restaurantId} FOR UPDATE`;
  const reward = await tx.loyaltyReward.findFirst({ where: { id: rewardId, restaurantId } });
  if (!reward?.isActive) throw new NotFoundError("The reward is not available any more.");
  if (reward.quantity !== null && reward.claimed >= reward.quantity) throw new ConflictError("The reward has run out.");
  const { voucher } = await issueVoucher(tx, { ...rewardVoucher(reward), ...(input.validDays ? { validDays: input.validDays } : {}), restaurantId, customerId, key, source });
  await tx.loyaltyReward.update({ where: { id: rewardId }, data: { claimed: { increment: 1 } } });
  return voucher;
}

export const holdFor = (voucher: Pick<Voucher, "id" | "restaurantId" | "customerId" | "name"> & { orderId?: string | null }) =>
  ({ restaurantId: voucher.restaurantId, customerId: voucher.customerId, ref: `voucher:${voucher.id}`, label: voucher.name, orderId: voucher.orderId });

/** Ends an unused voucher and gives its points back. */
export async function closeVoucher(tx: Tx, voucherId: string, status: "CANCELLED" | "EXPIRED", reason: string, actor?: Actor) {
  const { count } = await tx.voucher.updateMany({ where: { id: voucherId, status: "ACTIVE" }, data: { status } });
  if (!count) return false;
  const voucher = await tx.voucher.findUniqueOrThrow({ where: { id: voucherId } });
  await returnHold(tx, holdFor(voucher), reason, actor);
  if (FROM_STORE.includes(voucher.source) && voucher.sourceId) {
    await tx.loyaltyReward.updateMany({ where: { id: voucher.sourceId, claimed: { gt: 0 } }, data: { claimed: { decrement: 1 } } });
  }
  if (voucher.source === "RECOVERY" && voucher.sourceId) {
    await tx.serviceRecovery.updateMany({ where: { id: voucher.sourceId, status: "APPROVED" }, data: { status: "CANCELLED" } });
  }
  return true;
}

export async function expireVouchers(restaurantId: string, now = new Date(), limit = 500) {
  const due = await prisma.voucher.findMany({ where: { restaurantId, status: "ACTIVE", expiresAt: { lte: now } }, take: limit, select: { id: true, customerId: true } });
  let closed = 0;
  for (const { id, customerId } of due) {
    closed += Number(await prisma.$transaction(async (tx) => {
      await lockCustomer(tx, restaurantId, customerId);
      return closeVoucher(tx, id, "EXPIRED", "A reward was not used in time");
    }, { timeout: 15_000, maxWait: 10_000 }));
  }
  return closed;
}
