import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { inWindow, type BenefitConfig } from "@/lib/loyalty/benefits";
import { CONSENT_CHANNELS, type ConsentChannel } from "@/lib/loyalty/campaigns";
import { CHANNELS, type EntryType } from "@/lib/loyalty/program";
import { cardProgress } from "@/lib/loyalty/stamps";
import { normalizePhone } from "@/lib/cx/recognition";
import { prisma } from "@/lib/prisma";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { benefitChoiceSchema, guestOrderItemSchema } from "@/lib/validations/guest";
import { answerEventsSoon } from "@/services/campaigns/soon";
import { readConsents, saveConsents } from "@/services/campaigns/consent.service";
import { readGuestIdentity } from "@/services/cx/identity.service";
import { billTotals } from "@/lib/bill-totals";
import { sumMoney } from "@/lib/finance/money";
import { lineTotal } from "@/lib/pos/totals";
import { clockAt, offerRule, priceBenefits, priceCart } from "./checkout.service";
import { ensureOpen, lockCustomer, openLedger, readProgram, type Tx } from "./ledger.service";
import { enroll, memberProgress } from "./membership.service";
import { cardRules } from "./order-loyalty.service";
import { requireLoyalty } from "./ready";
import { usableVouchers, walletOf } from "./wallet.service";
import { claimReward, closeVoucher, issueVoucher, rewardProblem } from "./voucher.service";

const TX = { timeout: 20_000, maxWait: 10_000 };

async function venue(slug: string) {
  const restaurant = await prisma.restaurant.findFirst({
    where: { slug, isActive: true }, select: { id: true, name: true, slug: true, logoUrl: true, currency: true, timezone: true, taxRate: true, serviceChargeRate: true },
  });
  if (!restaurant) throw new NotFoundError("Restaurant not found.");
  return restaurant;
}

/** The customer this browser proved to be. Nothing personal is ever shown without it. */
async function customerOf(request: NextRequest, slug: string) {
  await requireLoyalty();
  const restaurant = await venue(slug);
  const identity = await readGuestIdentity(restaurant.id, requestCookies(request));
  return { restaurant, customerId: identity?.customerId ?? null };
}

async function requireCustomer(request: NextRequest, slug: string) {
  const { restaurant, customerId } = await customerOf(request, slug);
  if (!customerId) throw new AppError("Confirm who you are to see your rewards.", 403, "EMAIL_NOT_VERIFIED");
  return { restaurant, customerId };
}

/** What everyone may see: how the program works and what can be earned. */
async function publicProgram(restaurantId: string) {
  const [settings, levels, rewards] = await Promise.all([
    readProgram(prisma, restaurantId),
    prisma.membershipLevel.findMany({ where: { restaurantId, isActive: true }, orderBy: { rank: "asc" } }),
    prisma.loyaltyReward.findMany({ where: { restaurantId, isActive: true, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }, orderBy: [{ points: "asc" }, { name: "asc" }] }),
  ]);
  return { settings, levels, rewards };
}

export async function getRewards(request: NextRequest, slug: string) {
  const { restaurant, customerId } = await customerOf(request, slug);
  await ensureOpen(restaurant.id);
  const { settings, levels, rewards } = await publicProgram(restaurant.id);
  const { earn, redeem, referral } = settings;
  const program = {
    enabled: settings.enabled, autoEnroll: settings.autoEnroll, currency: restaurant.currency, restaurant: { name: restaurant.name, logoUrl: restaurant.logoUrl },
    earn: { mode: earn.mode, flatPoints: earn.flatPoints, spendPer: earn.spendPer, pointsPer: earn.pointsPer, minOrder: earn.minOrder, reviewPoints: earn.reviewPoints, expiryDays: earn.expiryDays },
    redeem: { pointValue: redeem.pointValue, minPoints: redeem.minPoints, maxPercent: redeem.maxPercent },
    referral: referral.enabled ? { points: referral.referrerPoints, percent: referral.refereePercent, minOrder: referral.minOrder } : null,
    levels: levels.map((l) => ({ id: l.id, name: l.name, color: l.color, icon: l.icon, multiplier: Number(l.multiplier), discountPercent: Number(l.discountPercent), benefits: l.benefits as string[], minSpend: Number(l.minSpend), minOrders: l.minOrders, minPoints: l.minPoints })),
  };
  const now = new Date();
  const happyHours = await runningHappyHours(restaurant.id, restaurant.timezone, now);
  const visible = (r: (typeof rewards)[number]) => ({ id: r.id, name: r.name, description: r.description, imageUrl: r.imageUrl, type: r.type, config: r.config as BenefitConfig, points: r.points, minOrder: Number(r.minOrder), channels: r.channels });
  if (!customerId) return { program, happyHours, me: null, rewards: rewards.map((r) => ({ ...visible(r), problem: null })) };

  const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId }, select: { name: true, loyaltyPoints: true } });
  const wallet = await walletOf(prisma, customerId);
  const points = customer.loyaltyPoints + wallet.elsewhere;
  const member = await prisma.membership.findUnique({ where: { customerId } });
  const consents = await readConsents(prisma, customerId);
  if (!member) return { program, happyHours, me: { member: null, name: customer.name, points, consents }, rewards: rewards.map((r) => ({ ...visible(r), problem: null })) };

  const [progress, vouchers, entries, held, lots, cards, events, invited, messages, coupons, taken] = await Promise.all([
    memberProgress(prisma, restaurant.id, member, settings),
    prisma.voucher.findMany({ where: usableVouchers(customerId, wallet), orderBy: { createdAt: "desc" }, take: 60 }),
    prisma.loyaltyEntry.findMany({ where: { customerId: { in: wallet.ids }, type: { not: "MOVED" } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 60, include: { transaction: { select: { pointsDelta: true, reason: true } } } }),
    prisma.voucher.aggregate({ where: { customerId, status: { in: ["ACTIVE", "HELD"] } }, _sum: { points: true } }),
    prisma.loyaltyEntry.findMany({ where: { customerId: { in: wallet.ids }, remaining: { gt: 0 }, expiresAt: { not: null } }, orderBy: { expiresAt: "asc" }, take: 5, select: { remaining: true, expiresAt: true } }),
    prisma.stampCard.findMany({ where: { restaurantId: restaurant.id, isActive: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, orderBy: { createdAt: "asc" } }),
    prisma.stampEvent.findMany({ where: { customerId }, select: { cardId: true, stamps: true, createdAt: true } }),
    prisma.referral.groupBy({ by: ["status"], where: { referrerId: customerId }, _count: true }),
    prisma.marketingMessage.findMany({ where: { customerId, channel: "IN_APP", status: "SENT" }, orderBy: { sentAt: "desc" }, take: 10, select: { id: true, subject: true, body: true, ctaLabel: true, ctaUrl: true, imageUrl: true, sentAt: true, readAt: true } }),
    personalCoupons(restaurant.id, customerId, member.levelId, now),
    prisma.voucher.groupBy({ by: ["sourceId"], where: { customerId, source: "REWARD", status: { in: ["ACTIVE", "HELD", "USED"] } }, _count: true }),
  ]);
  const nextLevel = progress.next && { name: progress.next.level.name, percent: progress.next.percent, parts: progress.next.parts };
  return {
    program,
    happyHours,
    me: {
      name: customer.name, points, heldPoints: held._sum.points ?? 0, consents,
      member: {
        number: member.number, status: member.status, joinedAt: member.joinedAt, levelId: member.levelId, levelUntil: member.levelUntil, referralCode: member.referralCode, cardToken: member.cardToken,
        birthday: member.birthMonth ? { month: member.birthMonth, day: member.birthDay! } : null, anniversary: member.anniversaryMonth ? { month: member.anniversaryMonth, day: member.anniversaryDay! } : null,
      },
      nextLevel,
      vouchers: vouchers.map((v) => ({ id: v.id, name: v.name, source: v.source, type: v.type, config: v.config as BenefitConfig, points: v.points, minOrder: Number(v.minOrder), channels: v.channels, status: v.status, expiresAt: v.expiresAt, usedAt: v.usedAt, createdAt: v.createdAt })),
      coupons,
      history: entries.filter((e) => !hiddenStep(e.type, e.key)).map((e) => ({ id: e.id, type: e.type as EntryType, points: e.type === "OPENING" ? e.balanceAfter : e.transaction.pointsDelta, reason: e.transaction.reason, branch: wallet.others.find((o) => o.customerId === e.customerId)?.branch ?? null, at: e.createdAt, expiresAt: e.expiresAt })),
      expiring: lots.map((l) => ({ points: l.remaining, at: l.expiresAt! })),
      cards: cards.map((card) => ({ id: card.id, name: card.name, description: card.description, mode: card.mode, reward: (card.reward as { name: string }).name, ...cardProgress(cardRules(card), events.filter((e) => e.cardId === card.id).map((e) => ({ stamps: e.stamps, at: e.createdAt })), now) })),
      invited: { joined: invited.reduce((sum, r) => sum + r._count, 0), rewarded: invited.find((r) => r.status === "QUALIFIED")?._count ?? 0 },
      messages,
    },
    rewards: rewards.map((r) => ({ ...visible(r), problem: rewardProblem(r, { levelId: member.levelId, balance: points, taken: taken.find((t) => t.sourceId === r.id)?._count ?? 0, now }) })),
  };
}
export type RewardsView = Awaited<ReturnType<typeof getRewards>>;

/** Using a reward writes three matching steps. Customers only need to see one of them. */
const hiddenStep = (type: string, key: string) => (type === "RELEASED" && key.startsWith("settle:")) || (type === "REDEEMED" && key.startsWith("use:"));

/** Offers that apply by themselves at this moment, for the notice above the menu. */
async function runningHappyHours(restaurantId: string, timezone: string, now: Date) {
  const offers = await prisma.loyaltyOffer.findMany({ where: { restaurantId, kind: "HAPPY_HOUR", isActive: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } });
  const clock = clockAt(now, timezone);
  return offers.map((o) => offerRule(o)).filter((o) => (!o.startsAt || o.startsAt <= now) && inWindow(o.window, clock) && !o.levelIds.length && !o.customerIds.length)
    .map((o) => ({ id: o.id, name: o.name, type: o.type, config: o.config, until: o.window?.to ?? null, selected: !!(o.config.productIds?.length || o.config.categoryIds?.length), channels: o.channels }));
}

/** Coupons made for this customer or their level. Public codes are not listed, because sharing them is up to the owner. */
async function personalCoupons(restaurantId: string, customerId: string, levelId: string | null, now: Date) {
  const offers = await prisma.loyaltyOffer.findMany({
    where: { restaurantId, kind: "COUPON", isActive: true, AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, { OR: [{ startsAt: null }, { startsAt: { lte: now } }] }] }, orderBy: { createdAt: "desc" }, take: 200,
  });
  const mine = offers.filter((o) => (o.customerIds as string[]).includes(customerId) || (!(o.customerIds as string[]).length && !!levelId && (o.levelIds as string[]).includes(levelId)));
  const used = mine.length ? await prisma.orderBenefit.groupBy({ by: ["refId"], where: { restaurantId, kind: "COUPON", customerId, refId: { in: mine.map((o) => o.id) }, status: { in: ["HELD", "USED"] } }, _count: true }) : [];
  return mine.filter((o) => o.perCustomer === null || (used.find((u) => u.refId === o.id)?._count ?? 0) < o.perCustomer)
    .map((o) => ({ id: o.id, code: o.code!, name: o.name, type: o.type, config: o.config as BenefitConfig, minOrder: Number(o.minOrder), endsAt: o.endsAt }));
}

const monthDay = z.object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })
  .refine((d) => d.day <= new Date(Date.UTC(2024, d.month, 0)).getUTCDate(), "This date does not exist.");
const id = z.string().min(1).max(64);
export const rewardActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join"), referralCode: z.string().trim().toUpperCase().max(20).default("") }),
  z.object({ action: z.literal("claim"), rewardId: id, requestId: z.uuid() }),
  z.object({ action: z.literal("return"), voucherId: id }),
  z.object({ action: z.literal("consent"), changes: z.partialRecord(z.enum(Object.keys(CONSENT_CHANNELS) as [ConsentChannel, ...ConsentChannel[]]), z.boolean()) }),
  z.object({ action: z.literal("dates"), birthday: monthDay.nullish(), anniversary: monthDay.nullish() }),
  z.object({ action: z.literal("read"), messageId: id }),
]);
export type RewardAction = z.infer<typeof rewardActionSchema>;

export async function runRewardAction(request: NextRequest, slug: string, input: RewardAction) {
  const { restaurant, customerId } = await requireCustomer(request, slug);
  const restaurantId = restaurant.id;
  await prisma.$transaction(async (tx) => {
    await openLedger(tx, restaurantId);
    switch (input.action) {
      case "join": {
        const member = await enroll(tx, restaurantId, customerId, "CUSTOMER");
        if (input.referralCode) await acceptInvitation(tx, restaurantId, customerId, input.referralCode, member.referralCode);
        return;
      }
      case "claim": return void (await claimReward(tx, { restaurantId, customerId, rewardId: input.rewardId, requestId: input.requestId }));
      case "return": {
        await lockCustomer(tx, restaurantId, customerId);
        const voucher = await tx.voucher.findFirst({ where: { id: input.voucherId, customerId, source: "REWARD" } });
        if (!voucher || !(await closeVoucher(tx, voucher.id, "CANCELLED", `Returned: ${voucher.name}`))) throw new ConflictError("This reward is already in use or was used.");
        return;
      }
      case "consent": return void (await saveConsents(tx, { restaurantId, customerId, changes: input.changes, source: "Customer, in the app" }));
      case "dates": return saveDates(tx, restaurantId, customerId, input);
      case "read": return void (await tx.marketingMessage.updateMany({ where: { id: input.messageId, customerId, readAt: null }, data: { readAt: new Date() } }));
    }
  }, TX);
  answerEventsSoon(restaurantId);
}

/** A birthday is set once. Changing it later goes through staff, or it could be moved to today again and again. */
async function saveDates(tx: Tx, restaurantId: string, customerId: string, input: Extract<RewardAction, { action: "dates" }>) {
  const member = await enroll(tx, restaurantId, customerId, "CUSTOMER");
  const fixed = "This date was already saved. Please ask our staff to correct it.";
  if (input.birthday && member.birthMonth && (member.birthMonth !== input.birthday.month || member.birthDay !== input.birthday.day)) throw new ConflictError(fixed);
  if (input.anniversary && member.anniversaryMonth && (member.anniversaryMonth !== input.anniversary.month || member.anniversaryDay !== input.anniversary.day)) throw new ConflictError(fixed);
  await tx.membership.update({
    where: { id: member.id },
    data: { ...(input.birthday ? { birthMonth: input.birthday.month, birthDay: input.birthday.day } : {}), ...(input.anniversary ? { anniversaryMonth: input.anniversary.month, anniversaryDay: input.anniversary.day } : {}) },
  });
}

/** Files a new customer under the friend who invited them, and gives them their welcome discount. */
export async function acceptInvitation(tx: Tx, restaurantId: string, customerId: string, code: string, ownCode?: string) {
  const { referral } = await readProgram(tx, restaurantId);
  if (!referral.enabled) throw new AppError("Invitations are not running at the moment.", 409, "REFERRALS_OFF");
  // One welcome per person, whichever branch they join first.
  const { ids } = await walletOf(tx, customerId);
  const existing = await tx.referral.findFirst({ where: { refereeId: { in: ids } } });
  if (existing) throw new ConflictError("You have already used an invitation.");
  const friend = await tx.membership.findUnique({ where: { restaurantId_referralCode: { restaurantId, referralCode: code } }, include: { customer: true } });
  if (!friend || friend.status !== "ACTIVE") throw new NotFoundError("This invitation code is not valid.");
  const me = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
  const samePerson = friend.customerId === customerId || code === ownCode || (!!me.phone && normalizePhone(me.phone) === normalizePhone(friend.customer.phone));
  if (samePerson) throw new ConflictError("You cannot invite yourself.");
  const [orders, purchases] = await Promise.all([
    tx.order.count({ where: { customerId: { in: ids }, status: { not: "CANCELLED" } } }), tx.loyaltyPurchase.count({ where: { customerId: { in: ids } } }),
  ]);
  if (orders || purchases) throw new ConflictError("Invitations are for new customers.");
  const invitation = await tx.referral.create({ data: { restaurantId, referrerId: friend.customerId, refereeId: customerId } });
  if (referral.refereePercent > 0) {
    await issueVoucher(tx, {
      restaurantId, customerId, key: `referral-welcome:${customerId}`, source: "REFERRAL", sourceId: invitation.id, name: `${referral.refereePercent}% off your first order`, type: "PERCENT",
      config: { percent: referral.refereePercent, ...(referral.refereeMaxDiscount ? { maxDiscount: referral.refereeMaxDiscount } : {}) }, minOrder: referral.minOrder, validDays: referral.validDays,
    });
  }
}

export const quoteSchema = benefitChoiceSchema.extend({ channel: z.enum(CHANNELS), items: z.array(guestOrderItemSchema).min(1).max(100), deliveryFee: z.number().min(0).max(1_000_000).default(0) });

/** The bill as it would be right now. Placing the order works everything out again. */
export async function quote(request: NextRequest, slug: string, input: z.infer<typeof quoteSchema>) {
  const { restaurant, customerId } = await customerOf(request, slug);
  if (input.couponCode) await assertSharedLimit(`coupon:${clientIp(request.headers)}`, 60, 10 * 60_000);
  const choice = customerId ? input : { couponCode: input.couponCode };
  const { lines } = await priceCart(prisma, restaurant.id, customerId, choice === input ? input.voucherIds : [], input.items);
  const result = await priceBenefits(prisma, { restaurantId: restaurant.id, timezone: restaurant.timezone, channel: input.channel, customerId, lines, deliveryFee: input.deliveryFee, choice });
  const subtotal = sumMoney(lines.map((l) => lineTotal(l.unitPrice, l.quantity)));
  const bill = billTotals(subtotal, result.discount, Number(restaurant.taxRate), input.channel === "DINE_IN" ? Number(restaurant.serviceChargeRate) : 0);
  return {
    subtotal, benefits: result.benefits, discount: result.discount, deliveryFee: result.deliveryFee, pointsUsed: result.pointsUsed, problems: result.problems,
    freeDishes: lines.slice(input.items.length).map((l) => ({ name: l.nameSnapshot, quantity: l.quantity })), ...bill, totalAmount: sumMoney([bill.totalAmount, result.deliveryFee]),
  };
}
export type Quote = Awaited<ReturnType<typeof quote>>;
