import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { BENEFIT_TYPES, FREE_ITEM_TYPES, type BenefitType } from "@/lib/loyalty/benefits";
import { isWebLink } from "@/lib/loyalty/campaigns";
import { CHANNELS, programSchema, type ProgramSettings } from "@/lib/loyalty/program";
import { prisma } from "@/lib/prisma";
import { recordStaffActivitySafe } from "@/lib/activity";
import { parseZonedDateTime } from "@/lib/timezone";
import type { TenantSession } from "@/types";
import { cleanCode } from "./checkout.service";
import { ensureOpen, readProgram } from "./ledger.service";
import { reviewLevel } from "./membership.service";

export type Staff = TenantSession & { restaurantId: string };

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);
const money = z.number().min(0).max(10_000_000);
const limit = z.number().int().min(1).max(10_000_000).nullable().default(null);
/** "2026-01-31T19:00" on the restaurant's clock. */
const moment = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/), z.literal("")]).default("");
const types = Object.keys(BENEFIT_TYPES) as [BenefitType, ...BenefitType[]];

const configSchema = z.object({
  percent: z.number().min(0.01).max(100).optional(), amount: money.optional(), maxDiscount: money.optional(), menuItemId: id.optional(), variantId: id.optional(), comboDealId: id.optional(), modifierId: id.optional(),
  quantity: z.number().int().min(1).max(20).optional(), productIds: z.array(id).max(200).optional(), categoryIds: z.array(id).max(100).optional(),
  buy: z.number().int().min(1).max(50).optional(), get: z.number().int().min(1).max(50).optional(), getProductIds: z.array(id).max(200).optional(), note: text(300).optional(),
}).strict();

const benefit = { type: z.enum(types), config: configSchema };
/** Every kind of benefit needs the detail that makes it work. */
function complete(value: { type: BenefitType; config: z.infer<typeof configSchema> }, ctx: z.RefinementCtx) {
  const need = (ok: unknown, message: string) => { if (!ok) ctx.addIssue({ code: "custom", message, path: ["config"] }); };
  if (value.type === "PERCENT") need(value.config.percent, "Enter the percentage.");
  if (value.type === "FIXED") need(value.config.amount, "Enter the amount.");
  if (value.type === "FREE_COMBO") need(value.config.comboDealId, "Choose the combo.");
  else if (FREE_ITEM_TYPES.includes(value.type)) need(value.config.menuItemId, "Choose the free dish.");
  if (value.type === "BUY_X_GET_Y") need(value.config.buy && value.config.get, "Enter how many to buy and how many are free.");
  if (value.type === "CUSTOM") need(value.config.note, "Describe the reward for your staff.");
}

export const levelInput = z.object({
  id: id.nullish(), name: text(40).min(2, "Name the level."), color: z.string().regex(/^#[0-9a-f]{6}$/i), icon: text(20).default("medal"), rank: z.number().int().min(1).max(100),
  minSpend: money.default(0), minOrders: z.number().int().min(0).max(100_000).default(0), minPoints: z.number().int().min(0).max(10_000_000).default(0),
  multiplier: z.number().min(0).max(20).default(1), discountPercent: z.number().min(0).max(100).default(0), birthdayPoints: z.number().int().min(0).max(100_000).default(0),
  benefits: z.array(text(80).min(1)).max(10).default([]), isActive: z.boolean().default(true),
});
export const rewardInput = z.object({
  id: id.nullish(), name: text(80).min(2, "Name the reward."), description: text(300).default(""), imageUrl: z.union([z.string().max(500).refine(isWebLink), z.literal("")]).default(""), ...benefit,
  points: z.number().int().min(0).max(10_000_000), minOrder: money.default(0), levelIds: z.array(id).max(20).default([]), channels: z.array(z.enum(CHANNELS)).default([]), startsAt: moment, endsAt: moment,
  quantity: limit, perCustomer: limit, validDays: z.number().int().min(1).max(365).default(30), isActive: z.boolean().default(true),
}).superRefine(complete);
export const offerInput = z.object({
  id: id.nullish(), kind: z.enum(["COUPON", "HAPPY_HOUR"]).default("COUPON"), code: text(40).default(""), name: text(80).min(2, "Name the offer."), description: text(300).default(""), ...benefit,
  minOrder: money.default(0), firstOrderOnly: z.boolean().default(false), birthdayOnly: z.boolean().default(false), levelIds: z.array(id).max(20).default([]), customerIds: z.array(id).max(2000).default([]),
  channels: z.array(z.enum(CHANNELS)).default([]), startsAt: moment, endsAt: moment,
  window: z.object({ days: z.array(z.number().int().min(0).max(6)).max(7), from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), to: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).nullable().default(null),
  usageLimit: limit, perCustomer: limit, isActive: z.boolean().default(true),
}).superRefine((value, ctx) => {
  complete(value, ctx);
  if (value.kind === "COUPON" && !/^[A-Z0-9-]{3,40}$/.test(cleanCode(value.code))) ctx.addIssue({ code: "custom", path: ["code"], message: "Use 3 to 40 letters, numbers or dashes for the code." });
  if (value.kind === "HAPPY_HOUR" && !["PERCENT", "FIXED"].includes(value.type)) ctx.addIssue({ code: "custom", path: ["type"], message: "A happy hour gives a percentage or an amount off." });
  if (value.kind === "HAPPY_HOUR" && !value.window) ctx.addIssue({ code: "custom", path: ["window"], message: "Choose the hours." });
});
export const cardInput = z.object({
  id: id.nullish(), name: text(80).min(2, "Name the card."), description: text(300).default(""), mode: z.enum(["QUANTITY", "VISIT"]), target: z.number().int().min(1).max(100),
  productIds: z.array(id).max(200).default([]), categoryIds: z.array(id).max(100).default([]), minOrder: money.default(0),
  reward: z.object({ name: text(80).min(2, "Name the reward."), ...benefit }).superRefine(complete),
  validDays: z.number().int().min(1).max(3650).nullable().default(null), rewardDays: z.number().int().min(1).max(365).default(30), repeatable: z.boolean().default(true), startsAt: moment, endsAt: moment, isActive: z.boolean().default(true),
});

async function timezoneOf(restaurantId: string) {
  return (await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } })).timezone;
}

async function period(restaurantId: string, input: { startsAt: string; endsAt: string }) {
  const zone = await timezoneOf(restaurantId);
  const startsAt = input.startsAt ? parseZonedDateTime(input.startsAt, zone) : null;
  const endsAt = input.endsAt ? parseZonedDateTime(input.endsAt, zone) : null;
  if (startsAt && endsAt && endsAt <= startsAt) throw new AppError("The end must be after the start.", 422, "INVALID_PERIOD");
  return { startsAt, endsAt };
}

/** Everything a record points at must belong to the same restaurant. */
async function assertOwn(restaurantId: string, refs: { dishes?: (string | undefined)[]; categories?: string[]; combos?: (string | undefined)[]; levels?: string[]; customers?: string[] }) {
  const clean = (list: (string | undefined)[] = []) => [...new Set(list.filter((x): x is string => !!x))];
  const [dishes, categories, combos, levels, customers] = [clean(refs.dishes), clean(refs.categories), clean(refs.combos), clean(refs.levels), clean(refs.customers)];
  const where = (ids: string[]) => ({ where: { restaurantId, id: { in: ids } } });
  const counts = await Promise.all([
    dishes.length ? prisma.menuItem.count(where(dishes)) : 0, categories.length ? prisma.menuCategory.count(where(categories)) : 0, combos.length ? prisma.comboDeal.count(where(combos)) : 0,
    levels.length ? prisma.membershipLevel.count(where(levels)) : 0, customers.length ? prisma.customer.count(where(customers)) : 0,
  ]);
  if ([dishes, categories, combos, levels, customers].some((list, i) => list.length !== counts[i])) throw new NotFoundError("Something chosen here no longer exists. Please choose again.");
}

const refsOf = (config: z.infer<typeof configSchema>) => ({ dishes: [config.menuItemId, ...(config.productIds ?? []), ...(config.getProductIds ?? [])], categories: config.categoryIds ?? [], combos: [config.comboDealId] });

async function save<T>(staff: Staff, what: string, name: string, work: () => Promise<T>): Promise<T> {
  try {
    const saved = await work();
    await recordStaffActivitySafe(prisma, { restaurantId: staff.restaurantId, userId: staff.userId, action: `Saved ${what} "${name}"`, entityType: "Loyalty", entityId: (saved as { id?: string }).id });
    return saved;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictError(`Another ${what} already uses this name or code.`);
    throw error;
  }
}

async function own(count: Promise<{ count: number }>) {
  if (!(await count).count) throw new NotFoundError("This record no longer exists.");
}

export async function saveLevel(staff: Staff, input: z.infer<typeof levelInput>) {
  const { restaurantId } = staff;
  const { id: key, ...data } = input;
  if (await prisma.membershipLevel.count({ where: { restaurantId, rank: data.rank, ...(key ? { id: { not: key } } : {}) } })) throw new ConflictError("Another level already has this position.");
  return save(staff, "membership level", data.name, async () => {
    if (!key) return prisma.membershipLevel.create({ data: { ...data, restaurantId } });
    await own(prisma.membershipLevel.updateMany({ where: { id: key, restaurantId }, data }));
    return { id: key };
  });
}

/** The usual five steps, without any discount or extra points until the owner decides on them. */
export async function addStandardLevels(staff: Staff) {
  const steps = [["Bronze", "#a16207", "medal", 0], ["Silver", "#71717a", "shield", 10_000], ["Gold", "#b45309", "award", 25_000], ["Platinum", "#475569", "gem", 60_000], ["VIP", "#18181b", "crown", 120_000]] as const;
  await ensureOpen(staff.restaurantId);
  await prisma.membershipLevel.createMany({ data: steps.map(([name, color, icon, minSpend], i) => ({ restaurantId: staff.restaurantId, name, color, icon, minSpend, rank: i + 1 })), skipDuplicates: true });
  return reviewAllLevels(staff.restaurantId);
}

/** Applies changed rules to every member. Balances are not touched. */
export async function reviewAllLevels(restaurantId: string, now = new Date()) {
  const settings = await readProgram(prisma, restaurantId);
  const members = await prisma.membership.findMany({ where: { restaurantId }, select: { customerId: true } });
  let changed = 0;
  for (const { customerId } of members) changed += Number(!!(await prisma.$transaction((tx) => reviewLevel(tx, restaurantId, customerId, settings, { now }), { timeout: 15_000, maxWait: 10_000 })));
  return { members: members.length, changed };
}

export async function saveReward(staff: Staff, input: z.infer<typeof rewardInput>) {
  const { restaurantId } = staff;
  const { id: key, startsAt, endsAt, config, ...rest } = input;
  await assertOwn(restaurantId, { ...refsOf(config), levels: rest.levelIds });
  const data = { ...rest, imageUrl: rest.imageUrl || null, config, ...(await period(restaurantId, { startsAt, endsAt })) };
  return save(staff, "reward", data.name, async () => {
    if (!key) return prisma.loyaltyReward.create({ data: { ...data, restaurantId } });
    await own(prisma.loyaltyReward.updateMany({ where: { id: key, restaurantId }, data }));
    return { id: key };
  });
}

export async function saveOffer(staff: Staff, input: z.infer<typeof offerInput>) {
  const { restaurantId } = staff;
  const { id: key, startsAt, endsAt, config, window, ...rest } = input;
  await assertOwn(restaurantId, { ...refsOf(config), levels: rest.levelIds, customers: rest.customerIds });
  const data = { ...rest, code: rest.kind === "COUPON" ? cleanCode(rest.code) : null, config, window: window ?? Prisma.DbNull, ...(await period(restaurantId, { startsAt, endsAt })) };
  return save(staff, rest.kind === "COUPON" ? "coupon" : "happy hour", data.name, async () => {
    if (!key) return prisma.loyaltyOffer.create({ data: { ...data, restaurantId, createdByName: staff.name } });
    await own(prisma.loyaltyOffer.updateMany({ where: { id: key, restaurantId, kind: rest.kind }, data }));
    return { id: key };
  });
}

export async function saveCard(staff: Staff, input: z.infer<typeof cardInput>) {
  const { restaurantId } = staff;
  const { id: key, startsAt, endsAt, ...rest } = input;
  const refs = refsOf(rest.reward.config);
  await assertOwn(restaurantId, { ...refs, dishes: [...refs.dishes, ...rest.productIds], categories: [...refs.categories, ...rest.categoryIds] });
  const data = { ...rest, ...(await period(restaurantId, { startsAt, endsAt })) };
  return save(staff, "stamp card", data.name, async () => {
    if (!key) return prisma.stampCard.create({ data: { ...data, restaurantId } });
    const now = await prisma.stampCard.findFirst({ where: { id: key, restaurantId }, include: { _count: { select: { events: true } } } });
    if (!now) throw new NotFoundError("This record no longer exists.");
    if (now._count.events && (now.target !== data.target || now.mode !== data.mode)) throw new ConflictError("Customers are already collecting on this card. Switch it off and create a new one instead.");
    return prisma.stampCard.update({ where: { id: key }, data });
  });
}

type Kind = "level" | "reward" | "offer" | "card";
/** Records that customers already used are switched off instead of removed, so their history stays readable. */
export async function removeRecord(staff: Staff, kind: Kind, key: string): Promise<{ removed: boolean }> {
  const { restaurantId } = staff;
  const where = { id: key, restaurantId };
  const inUse = {
    level: () => prisma.membership.count({ where: { restaurantId, levelId: key } }),
    reward: () => prisma.voucher.count({ where: { restaurantId, sourceId: key } }),
    offer: () => prisma.orderBenefit.count({ where: { restaurantId, refId: key } }),
    card: () => prisma.stampEvent.count({ where: { restaurantId, cardId: key } }),
  }[kind];
  const used = (await inUse()) > 0;
  const off = { isActive: false };
  if (kind === "level") {
    if (used) throw new ConflictError("Members are on this level. Move them or switch the level off first.");
    await own(prisma.membershipLevel.deleteMany({ where }));
  } else if (kind === "reward") await own(used ? prisma.loyaltyReward.updateMany({ where, data: off }) : prisma.loyaltyReward.deleteMany({ where }));
  else if (kind === "offer") await own(used ? prisma.loyaltyOffer.updateMany({ where, data: off }) : prisma.loyaltyOffer.deleteMany({ where }));
  else await own(used ? prisma.stampCard.updateMany({ where, data: off }) : prisma.stampCard.deleteMany({ where }));
  return { removed: !used };
}

export async function getCatalog(restaurantId: string) {
  await ensureOpen(restaurantId);
  const [settings, levels, rewards, offers, cards, uses, memberCounts, stamps, dishes, categories, combos, restaurant] = await Promise.all([
    readProgram(prisma, restaurantId),
    prisma.membershipLevel.findMany({ where: { restaurantId }, orderBy: { rank: "asc" } }),
    prisma.loyaltyReward.findMany({ where: { restaurantId }, orderBy: [{ isActive: "desc" }, { points: "asc" }] }),
    prisma.loyaltyOffer.findMany({ where: { restaurantId }, orderBy: [{ isActive: "desc" }, { createdAt: "desc" }] }),
    prisma.stampCard.findMany({ where: { restaurantId }, orderBy: [{ isActive: "desc" }, { createdAt: "desc" }] }),
    prisma.orderBenefit.groupBy({ by: ["refId"], where: { restaurantId, kind: { in: ["COUPON", "HAPPY_HOUR"] }, status: { in: ["HELD", "USED"] } }, _count: true, _sum: { amount: true } }),
    prisma.membership.groupBy({ by: ["levelId"], where: { restaurantId }, _count: true }),
    prisma.$queryRaw<{ cardId: string; customers: number; stamps: number }[]>`SELECT "cardId", COUNT(DISTINCT "customerId")::int AS customers, SUM(stamps)::int AS stamps FROM "StampEvent" WHERE "restaurantId" = ${restaurantId} GROUP BY 1`,
    prisma.menuItem.findMany({ where: { restaurantId }, orderBy: { name: "asc" }, select: { id: true, name: true, categoryId: true, basePrice: true, isAvailable: true, variants: { select: { id: true, name: true } }, modifiers: { select: { id: true, name: true } } } }),
    prisma.menuCategory.findMany({ where: { restaurantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.comboDeal.findMany({ where: { restaurantId }, orderBy: { name: "asc" }, select: { id: true, name: true, comboPrice: true, isActive: true } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true, logoUrl: true, currency: true, timezone: true, slug: true } }),
  ]);
  const finished = await prisma.voucher.groupBy({ by: ["sourceId"], where: { restaurantId, source: "STAMP", status: { not: "CANCELLED" } }, _count: true });
  return {
    restaurant, settings,
    levels: levels.map((l) => ({ ...l, minSpend: Number(l.minSpend), multiplier: Number(l.multiplier), discountPercent: Number(l.discountPercent), benefits: l.benefits as string[], members: memberCounts.find((m) => m.levelId === l.id)?._count ?? 0 })),
    rewards: rewards.map((r) => ({ ...r, minOrder: Number(r.minOrder), levelIds: r.levelIds as string[] })),
    offers: offers.map((o) => {
      const use = uses.find((u) => u.refId === o.id);
      return { ...o, minOrder: Number(o.minOrder), levelIds: o.levelIds as string[], customerIds: o.customerIds as string[], used: use?._count ?? 0, given: Number(use?._sum.amount ?? 0) };
    }),
    cards: cards.map((c) => ({ ...c, minOrder: Number(c.minOrder), productIds: c.productIds as string[], categoryIds: c.categoryIds as string[], customers: stamps.find((s) => s.cardId === c.id)?.customers ?? 0, stamps: stamps.find((s) => s.cardId === c.id)?.stamps ?? 0, completed: finished.find((f) => f.sourceId === c.id)?._count ?? 0 })),
    menu: { dishes: dishes.map((d) => ({ ...d, basePrice: Number(d.basePrice) })), categories, combos: combos.map((c) => ({ ...c, comboPrice: Number(c.comboPrice) })) },
  };
}
export type Catalog = Awaited<ReturnType<typeof getCatalog>>;

export const programInput = programSchema;
export async function saveProgram(staff: Staff, settings: ProgramSettings) {
  const { restaurantId } = staff;
  await assertOwn(restaurantId, { dishes: [...settings.earn.includeProducts, ...settings.earn.excludeProducts], categories: settings.earn.excludeCategories });
  const rewards = [settings.birthday.rewardId, settings.anniversary.rewardId].filter((x): x is string => !!x);
  if (rewards.length && (await prisma.loyaltyReward.count({ where: { restaurantId, id: { in: rewards } } })) !== new Set(rewards).size) throw new NotFoundError("The chosen reward no longer exists.");
  await ensureOpen(restaurantId);
  await prisma.loyaltyProgram.update({ where: { restaurantId }, data: { settings } });
  await recordStaffActivitySafe(prisma, { restaurantId, userId: staff.userId, action: "Changed the loyalty program rules", entityType: "Loyalty", entityId: restaurantId });
}
