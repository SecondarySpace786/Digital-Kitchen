import "server-only";
import { Prisma, type LoyaltyOffer } from "@prisma/client";
import { z } from "zod";
import { can, isOwner } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { toCsv } from "@/lib/csv";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import type { BenefitConfig, BenefitType } from "@/lib/loyalty/benefits";
import { cardProgress } from "@/lib/loyalty/stamps";
import { daysUntil } from "@/lib/loyalty/segments";
import { ENTRY_TYPES, type EntryType } from "@/lib/loyalty/program";
import { prisma } from "@/lib/prisma";
import { getZonedParts, startOfZonedDay, parseZonedDateTime } from "@/lib/timezone";
import { answerEventsSoon } from "@/services/campaigns/soon";
import { readConsents } from "@/services/campaigns/consent.service";
import type { Staff } from "./catalog.service";
import { ensureOpen, expiryFor, lockCustomer, openLedger, post, readProgram, type Actor, type Tx } from "./ledger.service";
import { enroll, memberProgress, setLevel } from "./membership.service";
import { cardRules } from "./order-loyalty.service";
import { claimReward, closeVoucher, issueVoucher, type VoucherSource } from "./voucher.service";

const TX = { timeout: 20_000, maxWait: 10_000 };
const id = z.string().min(1).max(64);
const whole = z.coerce.number().int().min(0).max(100_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const memberQuery = z.object({
  search: z.string().trim().max(200).default(""), level: z.string().max(64).default(""), status: z.enum(["", "ACTIVE", "SUSPENDED"]).default(""),
  minPoints: whole.optional(), maxPoints: whole.optional(), from: day.optional(), to: day.optional(),
  sort: z.enum(["recent", "points", "name"]).default("recent"), page: z.coerce.number().int().min(1).max(100_000).default(1), size: z.coerce.number().int().min(5).max(100).default(20),
});
export type MemberQuery = z.infer<typeof memberQuery>;

/** Accepts what a card scanner types: the token itself or the whole link around it. */
export const cardIn = (search: string) => search.match(/(?:[?&]card=|^)([0-9a-f]{32})\b/i)?.[1]?.toLowerCase() ?? null;

async function memberWhere(restaurantId: string, q: MemberQuery): Promise<Prisma.MembershipWhereInput> {
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  const card = cardIn(q.search);
  const digits = q.search.replace(/\D/g, "").replace(/^0/, "");
  const contains = { contains: q.search, mode: "insensitive" as const };
  return {
    restaurantId,
    ...(q.level === "NONE" ? { levelId: null } : q.level ? { levelId: q.level } : {}), ...(q.status ? { status: q.status } : {}),
    ...(q.from || q.to ? { joinedAt: { ...(q.from ? { gte: parseZonedDateTime(`${q.from}T00:00`, timezone) } : {}), ...(q.to ? { lt: startOfZonedDay(parseZonedDateTime(`${q.to}T12:00`, timezone), timezone, 1) } : {}) } } : {}),
    ...(q.minPoints !== undefined || q.maxPoints !== undefined ? { customer: { loyaltyPoints: { gte: q.minPoints, lte: q.maxPoints } } } : {}),
    ...(card ? { cardToken: card } : q.search ? { OR: [{ number: contains }, { customer: { name: contains } }, { customer: { email: contains } }, ...(digits.length >= 4 ? [{ customer: { phone: { contains: digits } } }] : [])] } : {}),
  };
}

const ORDER: Record<MemberQuery["sort"], Prisma.MembershipOrderByWithRelationInput[]> = {
  recent: [{ joinedAt: "desc" }, { id: "asc" }], points: [{ customer: { loyaltyPoints: "desc" } }, { id: "asc" }], name: [{ customer: { name: "asc" } }, { id: "asc" }],
};

async function memberRows(restaurantId: string, where: Prisma.MembershipWhereInput, q: MemberQuery, page: { skip: number; take: number }) {
  const rows = await prisma.membership.findMany({ where, orderBy: ORDER[q.sort], ...page, include: { customer: { select: { id: true, name: true, email: true, phone: true, loyaltyPoints: true } } } });
  const ids = rows.map((r) => r.customerId);
  const [levels, purchases, held] = await Promise.all([
    prisma.membershipLevel.findMany({ where: { restaurantId }, select: { id: true, name: true, color: true } }),
    prisma.loyaltyPurchase.groupBy({ by: ["customerId"], where: { customerId: { in: ids }, counts: true }, _sum: { amount: true }, _count: true, _max: { completedAt: true } }),
    prisma.voucher.groupBy({ by: ["customerId"], where: { customerId: { in: ids }, status: { in: ["ACTIVE", "HELD"] } }, _sum: { points: true }, _count: true }),
  ]);
  return rows.map((r) => {
    const bought = purchases.find((p) => p.customerId === r.customerId);
    const wallet = held.find((h) => h.customerId === r.customerId);
    return {
      customerId: r.customerId, number: r.number, name: r.customer.name, email: r.customer.email, phone: r.customer.phone, points: r.customer.loyaltyPoints, heldPoints: wallet?._sum.points ?? 0, rewards: wallet?._count ?? 0,
      status: r.status, level: levels.find((l) => l.id === r.levelId) ?? null, joinedAt: r.joinedAt, orders: bought?._count ?? 0, spend: Number(bought?._sum.amount ?? 0), lastOrderAt: bought?._max.completedAt ?? null,
    };
  });
}

export async function listMembers(staff: Staff, q: MemberQuery) {
  await ensureOpen(staff.restaurantId);
  const where = await memberWhere(staff.restaurantId, q);
  const [total, rows] = await Promise.all([prisma.membership.count({ where }), memberRows(staff.restaurantId, where, q, { skip: (q.page - 1) * q.size, take: q.size })]);
  return { total, rows, pages: Math.max(1, Math.ceil(total / q.size)) };
}
export type MemberRow = Awaited<ReturnType<typeof listMembers>>["rows"][number];

/** Customers who could be made members. */
export async function listCandidates(staff: Staff, search: string) {
  const contains = { contains: search, mode: "insensitive" as const };
  return prisma.customer.findMany({
    where: { restaurantId: staff.restaurantId, membership: null, ...(search ? { OR: [{ name: contains }, { email: contains }, { phone: contains }] } : {}) },
    orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, name: true, phone: true, email: true },
  });
}

export async function exportMembers(staff: Staff, q: MemberQuery) {
  if (!can(staff, "customers.manage")) throw new ForbiddenError("Your role cannot export customer data.");
  const rows = await memberRows(staff.restaurantId, await memberWhere(staff.restaurantId, q), q, { skip: 0, take: 20_000 });
  await recordStaffActivitySafe(prisma, { restaurantId: staff.restaurantId, userId: staff.userId, action: `Exported ${rows.length} loyalty members`, entityType: "Loyalty", entityId: staff.restaurantId });
  return toCsv(["Member ID", "Name", "Email", "Phone", "Level", "Status", "Points", "Points set aside", "Orders", "Spent", "Last order", "Joined"], rows.map((r) => [
    r.number, r.name, r.email, r.phone, r.level?.name ?? "", r.status, r.points, r.heldPoints, r.orders, r.spend, r.lastOrderAt?.toISOString().slice(0, 10), r.joinedAt.toISOString().slice(0, 10),
  ]));
}

export async function getMember(staff: Staff, customerId: string) {
  const { restaurantId } = staff;
  await ensureOpen(restaurantId);
  const member = await prisma.membership.findFirst({ where: { restaurantId, customerId }, include: { customer: true } });
  if (!member) throw new NotFoundError("This customer is not a member yet.");
  const settings = await readProgram(prisma, restaurantId);
  const [progress, entries, vouchers, events, consents, consentEvents, cards, stamps, invited, invitedBy, restaurant] = await Promise.all([
    memberProgress(prisma, restaurantId, member, settings),
    prisma.loyaltyEntry.findMany({ where: { customerId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100, include: { transaction: { select: { pointsDelta: true, reason: true } } } }),
    prisma.voucher.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.membershipEvent.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 50 }),
    readConsents(prisma, customerId),
    prisma.marketingConsentEvent.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.stampCard.findMany({ where: { restaurantId } }),
    prisma.stampEvent.findMany({ where: { customerId } }),
    prisma.referral.count({ where: { referrerId: customerId, status: "QUALIFIED" } }),
    prisma.referral.findUnique({ where: { refereeId: customerId }, include: { referrer: { select: { name: true } } } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }),
  ]);
  const now = new Date();
  return {
    customerId, number: member.number, cardToken: member.cardToken, status: member.status, statusReason: member.statusReason, name: member.customer.name, email: member.customer.email, phone: member.customer.phone,
    points: member.customer.loyaltyPoints, joinedAt: member.joinedAt, level: progress.current && { id: progress.current.id, name: progress.current.name, color: progress.current.color, icon: progress.current.icon }, levelUntil: member.levelUntil, levelLocked: member.levelLocked,
    stats: progress.stats, next: progress.next && { name: progress.next.level.name, percent: progress.next.percent, parts: progress.next.parts },
    birthday: member.birthMonth ? { month: member.birthMonth, day: member.birthDay! } : null, anniversary: member.anniversaryMonth ? { month: member.anniversaryMonth, day: member.anniversaryDay! } : null,
    daysToBirthday: daysUntil(member.birthMonth, member.birthDay, getZonedParts(now, restaurant.timezone)),
    entries: entries.map((e) => ({ id: e.id, type: e.type as EntryType, points: e.transaction.pointsDelta, reason: e.transaction.reason, before: e.balanceBefore, after: e.balanceAfter, at: e.createdAt, expiresAt: e.expiresAt, by: e.actorName })),
    vouchers: vouchers.map((v) => ({ id: v.id, name: v.name, source: v.source, status: v.status, points: v.points, expiresAt: v.expiresAt, usedAt: v.usedAt, at: v.createdAt })),
    events: events.map((e) => ({ id: e.id, kind: e.kind, from: e.fromLevel, to: e.toLevel, reason: e.reason, by: e.actorName, at: e.createdAt })),
    consents, consentEvents: consentEvents.map((e) => ({ id: e.id, channel: e.channel, granted: e.granted, source: e.source, at: e.createdAt })),
    cards: cards.filter((c) => c.isActive || stamps.some((s) => s.cardId === c.id)).map((c) => ({ id: c.id, name: c.name, ...cardProgress(cardRules(c), stamps.filter((s) => s.cardId === c.id).map((s) => ({ stamps: s.stamps, at: s.createdAt })), now) })),
    invited, invitedBy: invitedBy?.referrer.name ?? null,
  };
}
export type MemberDetail = Awaited<ReturnType<typeof getMember>>;

const reason = z.string().trim().min(3, "Give a reason.").max(300);
const date = z.object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) }).refine((d) => d.day <= new Date(Date.UTC(2024, d.month, 0)).getUTCDate(), "This date does not exist.").nullable();
export const memberActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enroll"), customerId: id }),
  z.object({ action: z.literal("adjust"), customerId: id, points: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, "Enter how many points."), reason, requestId: z.uuid() }),
  z.object({ action: z.literal("level"), customerId: id, levelId: id.nullable(), reason }),
  z.object({ action: z.literal("reward"), customerId: id, rewardId: id, reason, requestId: z.uuid() }),
  z.object({ action: z.literal("coupon"), customerId: id, offerId: id, reason, requestId: z.uuid() }),
  z.object({ action: z.literal("cancelVoucher"), customerId: id, voucherId: id, reason }),
  z.object({ action: z.literal("suspend"), customerId: id, reason }),
  z.object({ action: z.literal("reactivate"), customerId: id }),
  z.object({ action: z.literal("dates"), customerId: id, birthday: date, anniversary: date }),
]);
export type MemberAction = z.infer<typeof memberActionSchema>;

/** Till staff may enrol customers. Giving something away or changing a standing needs a manager. */
const MANAGER_ONLY: MemberAction["action"][] = ["adjust", "level", "reward", "coupon", "cancelVoucher", "suspend", "reactivate", "dates"];

export async function runMemberAction(staff: Staff, input: MemberAction) {
  const { restaurantId } = staff;
  const { customerId } = input;
  if (MANAGER_ONLY.includes(input.action) && !(can(staff, "customers.loyalty") && can(staff, "customers.manage"))) throw new ForbiddenError("Your role cannot change memberships.");
  const actor = { id: staff.userId, name: staff.name };
  await prisma.$transaction(async (tx) => {
    await openLedger(tx, restaurantId);
    await lockCustomer(tx, restaurantId, customerId);
    const member = await enroll(tx, restaurantId, customerId, "STAFF", actor);
    const log = (kind: string, why: string) => tx.membershipEvent.create({ data: { restaurantId, customerId, kind, reason: why, actorName: actor.name } });
    const settings = await readProgram(tx, restaurantId);
    let done = "Enrolled a loyalty member";
    switch (input.action) {
      case "enroll": break;
      case "adjust": {
        const limit = 5000;
        if (Math.abs(input.points) > limit && !isOwner(staff.role)) throw new AppError(`Only the owner can adjust more than ${limit} points at once.`, 403, "APPROVAL_REQUIRED");
        await post(tx, { restaurantId, customerId, type: "ADJUSTMENT", points: input.points, key: `adjust:${input.requestId}`, reason: input.reason, actor, expiresAt: input.points > 0 ? expiryFor(settings) : null });
        done = `Adjusted ${member.number} by ${input.points} points: ${input.reason}`;
        break;
      }
      case "level": {
        const level = input.levelId ? await tx.membershipLevel.findFirst({ where: { id: input.levelId, restaurantId } }) : null;
        if (input.levelId && !level) throw new NotFoundError("Membership level not found.");
        const from = member.levelId ? await tx.membershipLevel.findUnique({ where: { id: member.levelId }, select: { name: true } }) : null;
        await setLevel(tx, member, from?.name ?? null, level, "ASSIGNED", settings, { actor, reason: input.reason, locked: !!level });
        done = `Moved ${member.number} to ${level?.name ?? "no level"}`;
        break;
      }
      case "reward": {
        const voucher = await claimReward(tx, { restaurantId, customerId, rewardId: input.rewardId, requestId: input.requestId, actor, free: true });
        await log("REWARD_GIVEN", `${voucher.name}: ${input.reason}`);
        done = `Gave ${member.number} the reward ${voucher.name}`;
        break;
      }
      case "coupon": {
        await tx.$queryRaw`SELECT id FROM "LoyaltyOffer" WHERE id = ${input.offerId} AND "restaurantId" = ${restaurantId} FOR UPDATE`;
        const offer = await tx.loyaltyOffer.findFirst({ where: { id: input.offerId, restaurantId, kind: "COUPON", isActive: true } });
        if (!offer) throw new NotFoundError("This coupon is not active.");
        const { voucher } = await couponVoucher(tx, offer, customerId, `coupon:${input.requestId}`, "STAFF", actor);
        await log("COUPON_GIVEN", `${voucher.name}: ${input.reason}`);
        done = `Gave ${member.number} the coupon ${offer.code}`;
        break;
      }
      case "cancelVoucher": {
        const voucher = await tx.voucher.findFirst({ where: { id: input.voucherId, customerId, restaurantId } });
        if (!voucher || !(await closeVoucher(tx, voucher.id, "CANCELLED", `Cancelled by staff: ${input.reason}`, actor))) throw new AppError("This reward was already used or ended.", 409, "CONFLICT");
        done = `Cancelled ${voucher.name} of ${member.number}`;
        break;
      }
      case "suspend":
      case "reactivate": {
        const status = input.action === "suspend" ? "SUSPENDED" : "ACTIVE";
        const why = input.action === "suspend" ? input.reason : null;
        if (member.status === status) return;
        await tx.membership.update({ where: { id: member.id }, data: { status, statusReason: why } });
        await log(status === "ACTIVE" ? "REACTIVATED" : "SUSPENDED", why ?? "");
        done = `${status === "ACTIVE" ? "Reactivated" : "Paused"} membership ${member.number}`;
        break;
      }
      case "dates":
        await tx.membership.update({ where: { id: member.id }, data: { birthMonth: input.birthday?.month ?? null, birthDay: input.birthday?.day ?? null, anniversaryMonth: input.anniversary?.month ?? null, anniversaryDay: input.anniversary?.day ?? null } });
        done = `Corrected the dates of ${member.number}`;
        break;
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: staff.userId, action: done, entityType: "Customer", entityId: customerId });
  }, TX);
  answerEventsSoon(restaurantId);
}

/** Puts a coupon in one customer's wallet, ready to use once without typing a code. */
export function couponVoucher(tx: Tx, offer: LoyaltyOffer, customerId: string, key: string, source: VoucherSource, actor?: Actor) {
  const days = offer.endsAt ? Math.max(1, Math.ceil((offer.endsAt.getTime() - Date.now()) / 86_400_000)) : 30;
  return issueVoucher(tx, { restaurantId: offer.restaurantId, customerId, key, source, sourceId: null, name: offer.name, type: offer.type as BenefitType, config: offer.config as BenefitConfig, minOrder: Number(offer.minOrder), channels: offer.channels, validDays: Math.min(days, 365), actor });
}

export const historyQuery = z.object({
  search: z.string().trim().max(100).default(""), type: z.union([z.enum(Object.keys(ENTRY_TYPES) as [EntryType, ...EntryType[]]), z.literal("")]).default(""), from: day.optional(), to: day.optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1), size: z.coerce.number().int().min(10).max(100).default(25),
});

/** Every points movement in the restaurant, newest first. */
export async function pointsHistory(staff: Staff, q: z.infer<typeof historyQuery>, all = false) {
  const { restaurantId } = staff;
  await ensureOpen(restaurantId);
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  const contains = { contains: q.search, mode: "insensitive" as const };
  const where: Prisma.LoyaltyEntryWhereInput = {
    restaurantId, ...(q.type ? { type: q.type } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: parseZonedDateTime(`${q.from}T00:00`, timezone) } : {}), ...(q.to ? { lt: startOfZonedDay(parseZonedDateTime(`${q.to}T12:00`, timezone), timezone, 1) } : {}) } } : {}),
    ...(q.search ? { OR: [{ customer: { name: contains } }, { customer: { email: contains } }, { customer: { membership: { number: contains } } }, { transaction: { reason: contains } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.loyaltyEntry.count({ where }),
    prisma.loyaltyEntry.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: all ? 0 : (q.page - 1) * q.size, take: all ? 20_000 : q.size, include: { transaction: { select: { pointsDelta: true, reason: true } }, customer: { select: { id: true, name: true, email: true, membership: { select: { number: true } } } } } }),
  ]);
  return {
    total, pages: Math.max(1, Math.ceil(total / q.size)),
    rows: rows.map((e) => ({ id: e.id, customerId: e.customerId, name: e.customer.name ?? e.customer.email ?? "Customer", number: e.customer.membership?.number ?? null, type: e.type as EntryType, points: e.transaction.pointsDelta, before: e.balanceBefore, after: e.balanceAfter, reason: e.transaction.reason, by: e.actorName, at: e.createdAt, expiresAt: e.expiresAt })),
  };
}
export type HistoryRow = Awaited<ReturnType<typeof pointsHistory>>["rows"][number];

export async function listReferrals(staff: Staff) {
  const rows = await prisma.referral.findMany({ where: { restaurantId: staff.restaurantId }, orderBy: { createdAt: "desc" }, take: 200, include: { referrer: { select: { id: true, name: true, email: true } }, referee: { select: { id: true, name: true, email: true } } } });
  const [total, qualified, points] = await Promise.all([
    prisma.referral.count({ where: { restaurantId: staff.restaurantId } }), prisma.referral.count({ where: { restaurantId: staff.restaurantId, status: "QUALIFIED" } }),
    prisma.loyaltyTransaction.aggregate({ where: { restaurantId: staff.restaurantId, entry: { sourceType: "REFERRAL" } }, _sum: { pointsDelta: true } }),
  ]);
  const name = (c: { name: string | null; email: string | null }) => c.name ?? c.email ?? "Customer";
  return { total, qualified, points: points._sum.pointsDelta ?? 0, rows: rows.map((r) => ({ id: r.id, referrer: name(r.referrer), referrerId: r.referrer.id, referee: name(r.referee), refereeId: r.referee.id, status: r.status, at: r.createdAt, qualifiedAt: r.qualifiedAt })) };
}
