import "server-only";
import type { LoyaltyOffer, Prisma } from "@prisma/client";
import { AppError, ConflictError } from "@/lib/errors";
import { fromMinor, toMinor } from "@/lib/finance/money";
import { applyBenefits, FREE_ITEM_TYPES, GUEST, type BenefitConfig, type BenefitLine, type BenefitResult, type BenefitType, type Clock, type OfferRule, type Shopper, type TimeWindow, type VoucherRule } from "@/lib/loyalty/benefits";
import type { Channel, ProgramSettings } from "@/lib/loyalty/program";
import { daysUntil } from "@/lib/loyalty/segments";
import { getZonedParts } from "@/lib/timezone";
import { prisma } from "@/lib/prisma";
import { type SoldLine, priceItems, type CartLine, type PricedLine } from "@/services/pricing.service";
import { holdPoints, lockCustomer, readProgram, type Tx } from "./ledger.service";
import { loyaltyReadyIn } from "./ready";
import { gather, lockWallet, usableVouchers, walletOf } from "./wallet.service";

export interface BenefitChoice {
  couponCode?: string | null;
  voucherIds?: string[];
  points?: number;
}

export interface CheckoutInput {
  restaurantId: string;
  timezone: string;
  channel: Channel;
  /** Only a customer who proved who they are, or whom staff chose, may use personal benefits. */
  customerId: string | null;
  lines: PricedLine[];
  deliveryFee: number;
  choice: BenefitChoice;
  now?: Date;
}

export interface Checkout extends BenefitResult { shopper: Shopper; settings: ProgramSettings | null }

export const NOTHING = (input: Pick<CheckoutInput, "deliveryFee">): Checkout =>
  ({ benefits: [], discount: 0, deliveryFee: input.deliveryFee, pointsUsed: 0, problems: [], shopper: GUEST, settings: null });

export function clockAt(at: Date, timezone: string): Clock {
  const local = getZonedParts(at, timezone);
  return { at, day: new Date(Date.UTC(local.year, local.month - 1, local.day)).getUTCDay(), minute: local.hour * 60 + local.minute };
}

export const offerRule = (offer: LoyaltyOffer, used = 0, usedByCustomer = 0): OfferRule => ({
  id: offer.id, kind: offer.kind as OfferRule["kind"], code: offer.code, name: offer.name, type: offer.type as BenefitType, config: offer.config as BenefitConfig,
  minOrder: Number(offer.minOrder), firstOrderOnly: offer.firstOrderOnly, birthdayOnly: offer.birthdayOnly, levelIds: offer.levelIds as string[], customerIds: offer.customerIds as string[],
  channels: offer.channels, startsAt: offer.startsAt, endsAt: offer.endsAt, window: offer.window as unknown as TimeWindow | null, usageLimit: offer.usageLimit, perCustomer: offer.perCustomer,
  isActive: offer.isActive, used, usedByCustomer,
});

const LIVE = { status: { in: ["HELD", "USED"] } };

/** How often a person used the same head office coupon in the other branches that share their points. */
async function usesElsewhere(tx: Tx, offerIds: string[], customerId: string | null) {
  const others = customerId && offerIds.length ? (await walletOf(tx, customerId)).others.map((o) => o.customerId) : [];
  if (!others.length) return [];
  return tx.$queryRaw<{ refId: string; _count: number }[]>`
    SELECT mine."offerId" AS "refId", COUNT(DISTINCT b.id)::int AS "_count"
    FROM "Campaign" mine
    JOIN "SharedRecord" a ON a.kind = 'CAMPAIGN' AND a."targetId" = mine.id
    JOIN "SharedRecord" z ON z.kind = 'CAMPAIGN' AND z."sourceId" = a."sourceId" AND z."targetId" <> a."targetId"
    JOIN "Campaign" other ON other.id = z."targetId"
    JOIN "OrderBenefit" b ON b."refId" = other."offerId" AND b.kind = 'COUPON' AND b.status IN ('HELD', 'USED') AND b."customerId" = ANY(${others}::text[])
    WHERE mine."offerId" = ANY(${offerIds}::text[]) GROUP BY 1`;
}

async function countUses(tx: Tx, restaurantId: string, offers: LoyaltyOffer[], customerId: string | null) {
  const limited = offers.filter((o) => o.usageLimit !== null || o.perCustomer !== null).map((o) => o.id);
  if (!limited.length) return offers.map((o) => offerRule(o));
  const where: Prisma.OrderBenefitWhereInput = { restaurantId, kind: { in: ["COUPON", "HAPPY_HOUR"] }, refId: { in: limited }, ...LIVE };
  const [all, own, elsewhere] = await Promise.all([
    tx.orderBenefit.groupBy({ by: ["refId"], where, _count: true }),
    customerId ? tx.orderBenefit.groupBy({ by: ["refId"], where: { ...where, customerId }, _count: true }) : [],
    usesElsewhere(tx, offers.filter((o) => o.kind === "COUPON" && o.perCustomer !== null).map((o) => o.id), customerId),
  ]);
  const count = (rows: { refId: string; _count: number }[], id: string) => rows.find((r) => r.refId === id)?._count ?? 0;
  return offers.map((o) => offerRule(o, count(all, o.id), count(own, o.id) + count(elsewhere, o.id)));
}

async function shopperFor(tx: Tx, restaurantId: string, customerId: string | null, timezone: string, now: Date): Promise<Shopper & { active: boolean }> {
  if (!customerId) return { ...GUEST, active: false };
  const [member, priorOrders] = await Promise.all([
    tx.membership.findUnique({ where: { customerId } }),
    tx.order.count({ where: { restaurantId, customerId, status: { not: "CANCELLED" }, totalAmount: { gt: 0 } } }),
  ]);
  const active = !member || member.status === "ACTIVE";
  const level = active && member?.levelId ? await tx.membershipLevel.findFirst({ where: { id: member.levelId, isActive: true } }) : null;
  return {
    id: customerId, levelId: level?.id ?? null, levelName: level?.name ?? null, levelPercent: Number(level?.discountPercent ?? 0), priorOrders, active,
    isBirthday: daysUntil(member?.birthMonth ?? null, member?.birthDay ?? null, getZonedParts(now, timezone)) === 0,
  };
}

async function describeLines(tx: Tx, restaurantId: string, lines: PricedLine[]): Promise<BenefitLine[]> {
  const dishes = await tx.menuItem.findMany({ where: { restaurantId, id: { in: lines.flatMap((l) => l.menuItemId ?? []) } }, select: { id: true, categoryId: true } });
  return lines.map((line, i) => ({
    id: String(i), menuItemId: line.menuItemId ?? null, comboDealId: line.comboDealId ?? null, categoryId: dishes.find((d) => d.id === line.menuItemId)?.categoryId ?? null,
    variantId: line.selectedVariant?.id ?? null, modifierIds: (line.selectedModifiers ?? []).map((m) => m.id), quantity: line.quantity, unitPrice: line.unitPrice,
    variantPrice: line.selectedVariant?.priceDelta ?? 0, modifierPrices: Object.fromEntries((line.selectedModifiers ?? []).map((m) => [m.id, m.priceDelta])),
  }));
}

export const cleanCode = (code: string | null | undefined) => (code ?? "").trim().toUpperCase().replace(/\s+/g, "");

/**
 * Works out every discount for an order. With `lock`, the customer and the coupon
 * are held until the transaction ends, so a limit cannot be passed by two orders at once.
 */
export async function priceBenefits(tx: Tx, input: CheckoutInput, options: { lock?: boolean } = {}): Promise<Checkout> {
  if (!(await loyaltyReadyIn(tx))) return NOTHING(input);
  const { restaurantId, customerId, choice } = input;
  const now = input.now ?? new Date();
  const code = cleanCode(choice.couponCode);
  const voucherIds = [...new Set(choice.voucherIds ?? [])];
  const settings = await readProgram(tx, restaurantId);
  const spends = !!customerId && (voucherIds.length > 0 || !!choice.points);
  if (spends && options.lock) await gather(tx, restaurantId, customerId, { points: choice.points, voucherIds });
  // A coupon can be limited per person, and the same person may be ordering in another branch right now.
  if (code && customerId && options.lock) await lockWallet(tx, customerId);
  const wallet = spends ? await walletOf(tx, customerId) : null;
  const customer = customerId
    ? options.lock ? await lockCustomer(tx, restaurantId, customerId) : await tx.customer.findFirst({ where: { id: customerId, restaurantId }, select: { loyaltyPoints: true } })
    : null;
  if ((voucherIds.length || choice.points) && !customer) throw new AppError("Confirm who you are first to use your rewards.", 403, "EMAIL_NOT_VERIFIED");

  const found = await tx.loyaltyOffer.findMany({ where: { restaurantId, OR: [{ kind: "HAPPY_HOUR", isActive: true }, ...(code ? [{ kind: "COUPON", code }] : [])] }, orderBy: { id: "asc" } });
  if (options.lock) {
    for (const offer of found.filter((o) => o.usageLimit !== null || o.perCustomer !== null)) await tx.$queryRaw`SELECT id FROM "LoyaltyOffer" WHERE id = ${offer.id} FOR UPDATE`;
  }
  const offers = await countUses(tx, restaurantId, found, customerId);
  const shopper = await shopperFor(tx, restaurantId, customerId, input.timezone, now);
  if (!shopper.active && customerId && (voucherIds.length || choice.points)) throw new AppError("This membership is paused. Please ask our staff.", 403, "MEMBERSHIP_SUSPENDED");

  const vouchers = voucherIds.length ? await tx.voucher.findMany({ where: { ...usableVouchers(customerId!, wallet!), id: { in: voucherIds }, status: "ACTIVE" }, orderBy: { createdAt: "asc" } }) : [];
  const coupon = offers.find((o) => o.kind === "COUPON") ?? null;
  const result = applyBenefits({
    lines: await describeLines(tx, restaurantId, input.lines), channel: input.channel, clock: clockAt(now, input.timezone), shopper,
    happyHours: offers.filter((o) => o.kind === "HAPPY_HOUR"), coupon,
    vouchers: vouchers.map((v): VoucherRule => ({ id: v.id, name: v.name, source: v.source, type: v.type as BenefitType, config: v.config as BenefitConfig, minOrder: Number(v.minOrder), channels: v.channels, expiresAt: v.expiresAt })),
    points: choice.points ?? 0, balance: (customer?.loyaltyPoints ?? 0) + (wallet?.elsewhere ?? 0), deliveryFee: input.deliveryFee, settings,
  });
  if (code && !coupon) result.problems.push({ kind: "COUPON", refId: "", message: "This coupon code is not valid." });
  for (const id of voucherIds.filter((v) => !vouchers.some((known) => known.id === v))) result.problems.push({ kind: "VOUCHER", refId: id, message: "This reward was already used or has expired." });
  return { ...result, shopper, settings };
}

/** Adds the free dish of each chosen reward that is not in the cart yet, so the kitchen cooks it and stock is used. */
export async function withFreeDishes(tx: Tx, restaurantId: string, customerId: string | null, voucherIds: string[] | undefined, items: CartLine[]): Promise<{ added: CartLine[] }> {
  if (!customerId || !voucherIds?.length || !(await loyaltyReadyIn(tx))) return { added: [] };
  const vouchers = await tx.voucher.findMany({ where: { ...usableVouchers(customerId, await walletOf(tx, customerId)), id: { in: voucherIds }, status: "ACTIVE", type: { in: FREE_ITEM_TYPES } } });
  const added: CartLine[] = [];
  const have = new Map<string, number>();
  for (const line of items) {
    const id = line.menuItemId ?? line.comboDealId ?? "";
    have.set(id, (have.get(id) ?? 0) + line.quantity);
  }
  for (const voucher of vouchers) {
    const config = voucher.config as BenefitConfig;
    const id = config.menuItemId ?? config.comboDealId;
    if (!id) continue;
    const wanted = config.quantity ?? 1;
    const inCart = Math.min(wanted, have.get(id) ?? 0);
    have.set(id, (have.get(id) ?? 0) - inCart);
    if (inCart < wanted) added.push({ menuItemId: config.menuItemId, comboDealId: config.comboDealId, variantId: config.variantId, quantity: wanted - inCart, modifierIds: [], notes: "Reward" });
  }
  return { added };
}

/** Prices a cart including free dishes. The caller's lines come first and in the same order. */
export async function priceCart(tx: Tx, restaurantId: string, customerId: string | null, voucherIds: string[] | undefined, items: CartLine[], sold?: SoldLine[]) {
  if (sold) return { lines: await priceItems(tx, restaurantId, items, sold), added: 0 };
  const { added } = await withFreeDishes(tx, restaurantId, customerId, voucherIds, items);
  return { lines: await priceItems(tx, restaurantId, [...items, ...added]), added: added.length };
}

/** Refuses an order when something the customer chose no longer applies, so nobody pays a price they did not see. */
export function assertChosen(checkout: Checkout, expectedDiscount?: number) {
  const failed = checkout.problems[0];
  if (failed) throw new ConflictError(failed.message, { code: "BENEFIT_CHANGED", problems: checkout.problems });
  if (expectedDiscount !== undefined && toMinor(expectedDiscount) !== toMinor(checkout.discount)) {
    throw new ConflictError("Your offer changed since you opened the cart. Please check the new total.", { code: "BENEFIT_CHANGED", discount: checkout.discount });
  }
}

/** Ties the discounts to the order that was just created. Everything stays reserved until the order is finished or cancelled. */
export async function holdBenefits(tx: Tx, order: { id: string; restaurantId: string; orderNumber: string }, customerId: string | null, checkout: Checkout) {
  if (!checkout.settings || !checkout.benefits.length) return;
  await tx.orderBenefit.createMany({ data: checkout.benefits.map((b) => ({ ...b, restaurantId: order.restaurantId, orderId: order.id, customerId })) });
  const vouchers = checkout.benefits.filter((b) => b.kind === "VOUCHER").map((b) => b.refId);
  if (vouchers.length) {
    // Only a voucher that is still free can be taken, so two orders cannot use the same one.
    const { count } = await tx.voucher.updateMany({ where: { id: { in: vouchers }, restaurantId: order.restaurantId, customerId: customerId!, status: "ACTIVE" }, data: { status: "HELD", orderId: order.id } });
    if (count !== vouchers.length) throw new ConflictError("This reward was already used.");
  }
  if (checkout.pointsUsed && customerId) {
    await holdPoints(tx, { restaurantId: order.restaurantId, customerId, ref: `order:${order.id}`, label: `Points on ${order.orderNumber}`, orderId: order.id }, checkout.pointsUsed);
  }
}

export const staffBenefit = (discount: number, reason: string) =>
  discount > 0 ? [{ kind: "STAFF" as const, refId: "", label: reason ? `Staff discount: ${reason}` : "Staff discount", amount: fromMinor(toMinor(discount)), delivery: 0 }] : [];

/** The names and amounts behind a discount, so a receipt can say where it came from. */
export async function discountLines(orderIds: string[]) {
  if (!(await loyaltyReadyIn(prisma))) return [];
  const rows = await prisma.orderBenefit.findMany({ where: { orderId: { in: orderIds }, amount: { gt: 0 }, status: { not: "RELEASED" } }, orderBy: { createdAt: "asc" }, select: { label: true, amount: true } });
  return rows.map((r) => ({ label: r.label, amount: Number(r.amount) }));
}
