import "server-only";
import type { Prisma } from "@prisma/client";
import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";
import { eligibleSpending, pointsFor, spentBy, withinLimits, type EarnLine } from "@/lib/loyalty/points";
import type { Channel, ProgramSettings } from "@/lib/loyalty/program";
import { cardProgress, stampsFor, type CardRules, type StampLine } from "@/lib/loyalty/stamps";
import type { BenefitConfig, BenefitType } from "@/lib/loyalty/benefits";
import { startOfZonedDay } from "@/lib/timezone";
import { answerEventsSoon } from "@/services/campaigns/soon";
import { expiryFor, lockCustomer, openLedger, post, readProgram, returnHold, spendHold, type Tx } from "./ledger.service";
import { enroll, levelRule, recordEvent, reviewLevel } from "./membership.service";
import { loyaltyReadyIn } from "./ready";
import { holdFor, issueVoucher } from "./voucher.service";
import { gather, lockWallet } from "./wallet.service";

const orderInclude = {
  items: { select: { id: true, menuItemId: true, quantity: true, unitPrice: true, menuItem: { select: { categoryId: true } } } },
  itemShares: true,
  benefits: true,
  payments: { where: { status: { in: ["SUCCEEDED", "REFUNDED"] } }, select: { amount: true, status: true, refunds: { select: { amount: true } } } },
  restaurant: { select: { timezone: true } },
} satisfies Prisma.OrderInclude;
type LoadedOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/**
 * Brings points, stamps, rewards and referrals in line with an order as it stands now.
 * Call it whenever an order or its payments change, inside the same transaction. Every
 * step compares what should be with what is, so calling it again changes nothing.
 */
export async function syncOrderLoyalty(tx: Tx, orderId: string) {
  if (!(await loyaltyReadyIn(tx))) return;
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({ where: { id: orderId }, include: orderInclude });
  if (!order) return;

  const received = toMinor(sumMoney(order.payments.map((p) => p.amount)));
  const kept = order.payments.filter((p) => p.status === "SUCCEEDED").reduce((sum, p) => sum + toMinor(p.amount) - toMinor(sumMoney(p.refunds.map((r) => r.amount))), 0);
  const total = toMinor(order.totalAmount);
  const undone = order.status === "CANCELLED" || (order.status === "COMPLETED" && received > 0 && kept <= 0);
  const finished = order.status === "COMPLETED" && received >= total && !undone;
  if (!finished && !undone) return;

  await openLedger(tx, order.restaurantId);
  const settings = await readProgram(tx, order.restaurantId);
  await settleBenefits(tx, order, undone);
  if (!settings.enabled) return;
  const people = await ownersOf(tx, order);
  const customers = [...new Set([...people.values()].flat().filter(Boolean))].sort();
  for (const customerId of customers) await settleCustomer(tx, order, customerId, people, settings, { undone, kept: fromMinor(kept) });
  if (customers.length) answerEventsSoon(order.restaurantId);
}

async function settleBenefits(tx: Tx, order: LoadedOrder, undone: boolean) {
  await tx.orderBenefit.updateMany({ where: { orderId: order.id, status: { not: undone ? "RELEASED" : "USED" } }, data: { status: undone ? "RELEASED" : "USED" } });
  const vouchers = await tx.voucher.findMany({ where: { orderId: order.id }, orderBy: { id: "asc" } });
  for (const voucher of vouchers) {
    if (undone) {
      await tx.voucher.update({ where: { id: voucher.id }, data: { status: "ACTIVE", orderId: null, usedAt: null } });
      if (voucher.source === "RECOVERY") {
        await tx.serviceRecovery.updateMany({ where: { id: voucher.sourceId ?? "", status: "COMPLETED" }, data: { status: "APPROVED", completedAt: null, resultOrderId: null } });
      }
    } else if (voucher.status === "HELD") {
      await tx.voucher.update({ where: { id: voucher.id }, data: { status: "USED", usedAt: new Date() } });
      await spendHold(tx, holdFor(voucher));
      if (voucher.source === "RECOVERY") {
        await tx.serviceRecovery.updateMany({ where: { id: voucher.sourceId ?? "", status: "APPROVED" }, data: { status: "COMPLETED", completedAt: new Date(), resultOrderId: order.id } });
      }
    }
  }
  if (!order.customerId) return;
  const hold = { restaurantId: order.restaurantId, customerId: order.customerId, ref: `order:${order.id}`, label: `Points on ${order.orderNumber}`, orderId: order.id };
  if (undone) await returnHold(tx, hold, `Returned from ${order.orderNumber}`);
  else await spendHold(tx, hold);
}

/** Who each line was for, as customer ids. An empty string is a guest nobody has identified. */
async function ownersOf(tx: Tx, order: LoadedOrder): Promise<Map<string, string[]>> {
  const payer = order.customerId ?? "";
  if (!order.itemShares.length || !order.diningSessionId) return new Map(order.items.map((i) => [i.id, [payer]]));
  const people = await tx.guestParticipant.findMany({ where: { sessionId: order.diningSessionId, status: { not: "PENDING" } }, select: { id: true, guestKey: true, customerId: true } });
  // The person who sent the order is known from the order itself, even before they joined the group by name.
  const customerOf = (id: string) => { const p = people.find((x) => x.id === id); return p?.customerId ?? (p && p.guestKey === order.guestKey ? payer : ""); };
  return new Map(order.items.map((item) => {
    const share = order.itemShares.find((s) => s.orderItemId === item.id);
    if (!share?.participantId) return [item.id, [payer]];
    if (!share.isShared) return [item.id, [customerOf(share.participantId)]];
    const chosen = share.sharedWith as string[];
    return [item.id, (chosen.length ? chosen : people.map((p) => p.id)).map(customerOf)];
  }));
}

async function settleCustomer(tx: Tx, order: LoadedOrder, customerId: string, people: Map<string, string[]>, settings: ProgramSettings, state: { undone: boolean; kept: number }) {
  const { restaurantId } = order;
  const wallet = await lockWallet(tx, customerId);
  const customer = await lockCustomer(tx, restaurantId, customerId);
  const where = { orderId_customerId: { orderId: order.id, customerId } };
  const before = await tx.loyaltyPurchase.findUnique({ where });
  // Points given by the earlier rule, when the order was placed.
  const early = await tx.loyaltyTransaction.findMany({ where: { orderId: order.id, customerId, entry: null, NOT: { reason: { contains: "feedback" } } }, select: { pointsDelta: true } });
  const legacy = before ? 0 : early.reduce((sum, t) => sum + Math.max(0, t.pointsDelta), 0);
  const legacyUsed = early.reduce((sum, t) => sum - Math.min(0, t.pointsDelta), 0);
  if (state.undone && legacyUsed) {
    await post(tx, { restaurantId, customerId, orderId: order.id, type: "REFUNDED", points: legacyUsed, key: `legacy-return:${order.id}`, reason: `Returned from ${order.orderNumber}` });
  }
  if (state.undone && !before && !legacy) return;

  const lines: EarnLine[] = order.items.map((i) => ({ menuItemId: i.menuItemId, categoryId: i.menuItem?.categoryId ?? null, price: Number(i.unitPrice) * i.quantity, owners: people.get(i.id) ?? [] }));
  const amounts = { channel: order.orderType as Channel, subtotal: Number(order.subtotal), discount: Number(order.discountAmount), tax: Number(order.taxAmount), service: Number(order.serviceCharge), delivery: Number(order.deliveryFee), total: Number(order.totalAmount), paid: state.kept, lines };
  const amount = spentBy(amounts, customerId);
  if (!before && !legacy && amount <= 0) return;

  const now = new Date();
  const completedAt = before?.completedAt ?? order.completedAt ?? now;
  let points = before?.points ?? legacy;
  if (state.undone) points = 0;
  else if (before?.counts && toMinor(amount) < toMinor(before.amount)) points = Math.floor((before.points * toMinor(amount)) / toMinor(before.amount));
  else if ((!before && !legacy) || before?.counts === false) points = await newPoints(tx, order, customerId, customer.loyaltyPoints, eligibleSpending(amounts, settings.earn).get(customerId) ?? 0, settings);

  const data = { amount: state.undone ? 0 : amount, points, counts: !state.undone };
  await tx.loyaltyPurchase.upsert({ where, create: { restaurantId, orderId: order.id, customerId, channel: order.orderType, completedAt, ...data }, update: data });
  const change = points - (before?.points ?? legacy);
  const step = before ? before.updatedAt.getTime() : 0;
  const move = { restaurantId, customerId, orderId: order.id, source: { type: "ORDER", id: order.id } };
  if (change > 0) await post(tx, { ...move, type: "EARNED", points: change, key: `earn:${order.id}:${customerId}:${step}`, reason: `Earned on order ${order.orderNumber}`, expiresAt: expiryFor(settings, now) });
  if (change < 0) {
    await bringBack(tx, restaurantId, customerId, -change);
    const earned = await tx.loyaltyEntry.findFirst({ where: { customerId, orderId: order.id, type: "EARNED" }, select: { id: true } });
    await post(tx, { ...move, type: "REVERSED", points: change, key: `reverse:${order.id}:${customerId}:${step}`, reason: `Taken back from ${order.orderNumber}: ${order.status === "CANCELLED" ? "cancelled" : "refunded"}`, upToBalance: true, fromEntry: earned?.id });
  }

  await syncStamps(tx, order, customerId, people, state.undone, amount, now);
  await syncReferral(tx, order, customerId, settings, state.undone, amount);
  const lowered = !!before && (state.undone || toMinor(amount) < toMinor(before.amount));
  await reviewLevel(tx, restaurantId, customerId, settings, { refunded: lowered });
  // Spending in one branch counts for the level in every branch that shares the points.
  for (const other of wallet.others) await reviewLevel(tx, other.restaurantId, other.customerId, await readProgram(tx, other.restaurantId), { refunded: lowered });
  if (!state.undone && !before) await recordPurchase(tx, order, customerId, amount);
}

/** Points that are taken back can have moved to another branch in the meantime. */
async function bringBack(tx: Tx, restaurantId: string, customerId: string, points: number) {
  const { elsewhere } = await lockWallet(tx, customerId);
  const { loyaltyPoints } = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { loyaltyPoints: true } });
  await gather(tx, restaurantId, customerId, { points: Math.min(points, loyaltyPoints + elsewhere) });
}

async function newPoints(tx: Tx, order: LoadedOrder, customerId: string, balance: number, eligible: number, settings: ProgramSettings) {
  const { earn } = settings;
  const member = await tx.membership.findUnique({ where: { customerId } }) ?? (settings.autoEnroll ? await enroll(tx, order.restaurantId, customerId, "ORDER") : null);
  if (member?.status !== "ACTIVE") return 0;
  // A flat reward is for the order, so only the person it is filed under gets it.
  if (earn.mode === "FLAT" && customerId !== order.customerId) return 0;
  const level = member.levelId ? await tx.membershipLevel.findFirst({ where: { id: member.levelId, isActive: true } }) : null;
  const points = pointsFor(eligible, earn, level ? levelRule(level).multiplier : 1);
  if (!points || (earn.maxPerDay === null && earn.maxBalance === null)) return points;
  const today = await tx.loyaltyPurchase.aggregate({ where: { customerId, completedAt: { gte: startOfZonedDay(new Date(), order.restaurant.timezone) } }, _sum: { points: true } });
  return withinLimits(points, earn, today._sum.points ?? 0, balance);
}

export const cardRules = (card: { mode: string; target: number; productIds: unknown; categoryIds: unknown; minOrder: unknown; validDays: number | null; repeatable: boolean }): CardRules => ({
  mode: card.mode as CardRules["mode"], target: card.target, productIds: card.productIds as string[], categoryIds: card.categoryIds as string[], minOrder: Number(card.minOrder), validDays: card.validDays, repeatable: card.repeatable,
});

async function syncStamps(tx: Tx, order: LoadedOrder, customerId: string, people: Map<string, string[]>, undone: boolean, spent: number, now: Date) {
  const { restaurantId } = order;
  const at = order.completedAt ?? now;
  const existing = await tx.stampEvent.findMany({ where: { orderId: order.id, customerId } });
  const cards = await tx.stampCard.findMany({
    where: { restaurantId, OR: [{ id: { in: existing.map((e) => e.cardId) } }, { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: at } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: at } }] }] }] },
  });
  const member = cards.length ? await tx.membership.findUnique({ where: { customerId } }) : null;
  if (!member) return;
  // A stamp belongs to whoever ordered the dish. A shared dish stamps the first person it was for.
  const lines: StampLine[] = order.items.filter((i) => people.get(i.id)?.[0] === customerId)
    .map((i) => ({ menuItemId: i.menuItemId, categoryId: i.menuItem?.categoryId ?? null, quantity: i.quantity, unitPrice: Number(i.unitPrice) }));
  const free = await freeUnitsOn(tx, order);
  for (const line of lines) {
    const given = Math.min(line.quantity, free.get(line.menuItemId ?? "") ?? 0);
    line.quantity -= given;
    free.set(line.menuItemId ?? "", (free.get(line.menuItemId ?? "") ?? 0) - given);
  }
  for (const card of cards) {
    const rules = cardRules(card);
    const mine = existing.find((e) => e.cardId === card.id);
    const stamps = undone || (!mine && member.status !== "ACTIVE") ? 0 : stampsFor(rules, lines, spent);
    if (!mine && !stamps) continue;
    if (mine?.stamps === stamps) continue;
    await tx.stampEvent.upsert({
      where: { cardId_customerId_orderId: { cardId: card.id, customerId, orderId: order.id } }, create: { restaurantId, cardId: card.id, customerId, orderId: order.id, stamps, createdAt: at }, update: { stamps },
    });
    const events = await tx.stampEvent.findMany({ where: { cardId: card.id, customerId }, select: { stamps: true, createdAt: true } });
    const { completed } = cardProgress(rules, events.map((e) => ({ stamps: e.stamps, at: e.createdAt })), now);
    await syncCardRewards(tx, { id: card.id, restaurantId, name: card.name, reward: card.reward, rewardDays: card.rewardDays }, customerId, completed, order.id);
  }
}

async function freeUnitsOn(tx: Tx, order: LoadedOrder) {
  const vouchers = await tx.voucher.findMany({ where: { orderId: order.id }, select: { config: true } });
  const free = new Map<string, number>();
  for (const { config } of vouchers) {
    const { menuItemId, quantity } = config as BenefitConfig;
    if (menuItemId) free.set(menuItemId, (free.get(menuItemId) ?? 0) + (quantity ?? 1));
  }
  return free;
}

async function syncCardRewards(tx: Tx, card: { id: string; restaurantId: string; name: string; reward: Prisma.JsonValue; rewardDays: number }, customerId: string, completed: number, orderId: string) {
  const prefix = `stamp:${card.id}:${customerId}:`;
  const issued = await tx.voucher.findMany({ where: { restaurantId: card.restaurantId, key: { startsWith: prefix } } });
  const reward = card.reward as unknown as { name: string; type: BenefitType; config: BenefitConfig };
  for (let n = 1; n <= completed; n++) {
    const known = issued.find((v) => v.key === `${prefix}${n}`);
    if (known?.status === "CANCELLED") await tx.voucher.update({ where: { id: known.id }, data: { status: "ACTIVE" } });
    if (known) continue;
    await issueVoucher(tx, { restaurantId: card.restaurantId, customerId, key: `${prefix}${n}`, source: "STAMP", sourceId: card.id, name: reward.name, type: reward.type, config: reward.config, validDays: card.rewardDays });
    await recordEvent(tx, { restaurantId: card.restaurantId, customerId, type: "STAMPS_COMPLETED", key: `stamps:${prefix}${n}`, orderId, data: { card: card.name } });
  }
  // A refund can undo a full card, unless its reward has already been enjoyed.
  const extra = issued.filter((v) => v.status === "ACTIVE" && Number(v.key.slice(prefix.length)) > completed);
  await tx.voucher.updateMany({ where: { id: { in: extra.map((v) => v.id) } }, data: { status: "CANCELLED" } });
}

async function syncReferral(tx: Tx, order: LoadedOrder, customerId: string, settings: ProgramSettings, undone: boolean, spent: number) {
  const referral = await tx.referral.findUnique({ where: { refereeId: customerId } });
  if (!referral) return;
  const { restaurantId } = order;
  const bonus = { restaurantId, customerId: referral.referrerId, source: { type: "REFERRAL", id: referral.id } };
  if (referral.status === "QUALIFIED" && referral.orderId === order.id && (undone || toMinor(spent) < toMinor(settings.referral.minOrder))) {
    await tx.referral.update({ where: { id: referral.id }, data: { status: "JOINED", orderId: null, qualifiedAt: null } });
    const given = await tx.loyaltyEntry.findUnique({ where: { restaurantId_key: { restaurantId, key: `referral:${referral.id}:${order.id}` } }, include: { transaction: true } });
    if (given) await bringBack(tx, restaurantId, referral.referrerId, given.transaction.pointsDelta);
    if (given) await post(tx, { ...bonus, type: "REVERSED", points: -given.transaction.pointsDelta, key: `referral-back:${referral.id}:${order.id}`, reason: "An invited friend's order was refunded", upToBalance: true, fromEntry: given.id });
    return;
  }
  if (undone || referral.status !== "JOINED" || !settings.referral.enabled || spent <= 0 || toMinor(spent) < toMinor(settings.referral.minOrder)) return;
  const { count } = await tx.referral.updateMany({ where: { id: referral.id, status: "JOINED" }, data: { status: "QUALIFIED", orderId: order.id, qualifiedAt: new Date() } });
  if (!count) return;
  const earlier = await tx.referral.count({ where: { referrerId: referral.referrerId, status: "QUALIFIED", id: { not: referral.id } } });
  if (settings.referral.maxPerReferrer !== null && earlier >= settings.referral.maxPerReferrer) return;
  const referrer = await tx.membership.findUnique({ where: { customerId: referral.referrerId } });
  if (settings.referral.referrerPoints && referrer?.status === "ACTIVE") {
    await post(tx, { ...bonus, type: "REFERRAL_BONUS", points: settings.referral.referrerPoints, key: `referral:${referral.id}:${order.id}`, reason: "A friend you invited placed an order", expiresAt: expiryFor(settings) });
  }
  await recordEvent(tx, { restaurantId, customerId: referral.referrerId, type: "REFERRAL", key: `referral:${referral.id}` });
}

async function recordPurchase(tx: Tx, order: LoadedOrder, customerId: string, amount: number) {
  const sums = await tx.loyaltyPurchase.aggregate({ where: { customerId, counts: true }, _sum: { amount: true }, _count: true });
  const spend = Number(sums._sum.amount ?? 0);
  const event = { restaurantId: order.restaurantId, customerId, orderId: order.id, data: { orders: sums._count, spend, spendBefore: sumMoney([spend, -amount]), channel: order.orderType } };
  await recordEvent(tx, { ...event, type: "ORDER_COMPLETED", key: `order:${order.id}:${customerId}` });
  if (sums._count === 1) await recordEvent(tx, { ...event, type: "FIRST_ORDER", key: `first:${customerId}` });
}
