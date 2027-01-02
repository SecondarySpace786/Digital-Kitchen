import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { inheritDemo } from "@/lib/demo/sandbox";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { assertFreshLogin } from "@/lib/fresh-login";
import { BRANCH_STATUSES, covers, isOperating, NEXT_STATUS, suggestCode, type BranchStatus } from "@/lib/organization/branch";
import { ORG_ROLES, orgRole } from "@/lib/organization/roles";
import { slugProblem, SLUG_MAX } from "@/lib/seo/addresses";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/utils";
import { deliveryReady } from "@/services/delivery/ready";
import { claimAddress } from "@/services/seo/address.service";
import { shareIngredients, shareSuppliers } from "./catalogue.service";
import { id, isOrganizationOwner, lockOrganization, logOrganization, orgAction, readBranches, type OrgActor, type OrgResource } from "./context";
import { FINISHED } from "@/lib/organization/transfers";
import { activeGrant, announceAccess } from "./access.service";
import { copyMenu } from "./menu.service";
import { guardSharedSettings, inheritSettings } from "./settings.service";

type Db = Prisma.TransactionClient;

const optional = (max = 200) => z.string().trim().max(max).transform((v) => v || null).nullish();
const image = z.union([z.literal(""), z.url().max(500), z.string().startsWith("/uploads/").max(500)]).transform((v) => v || null).nullish();
const clock = z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Write the time as 11:00.")]).transform((v) => v || null).nullish();
const degrees = (limit: number) => z.union([z.literal("").transform(() => null), z.coerce.number().min(-limit).max(limit)]).nullish();
const day = z.union([z.literal("").transform(() => null), z.iso.date("Choose a date.")]).nullish();

const PAYMENT_METHODS = ["CARD", "APPLE_PAY", "GOOGLE_PAY", "EASYPAISA", "JAZZCASH", "BANK_TRANSFER", "CASH"] as const;

const detailsSchema = z.object({
  name: z.string().trim().min(2, "Name the branch.").max(80),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}-?[A-Z0-9]{0,6}$/, "Use letters and numbers, such as GJT-01."),
  city: optional(80), province: optional(80), country: optional(80), region: optional(80), address: optional(300), mapUrl: z.union([z.literal(""), z.url().startsWith("http").max(500)]).transform((v) => v || null).nullish(),
  latitude: degrees(90), longitude: degrees(180),
  phone: optional(30), whatsapp: optional(30), email: z.union([z.literal(""), z.email()]).transform((v) => v || null).nullish(),
  logoUrl: image, coverImageUrl: image,
  openingTime: clock, closingTime: clock, openingDays: optional(60), timezone: z.string().max(60).refine(isTimezone, "Choose a time zone."),
  holidays: z.array(z.object({ date: z.iso.date(), name: z.string().trim().max(60).default("") })).max(60).optional(),
  taxRate: z.coerce.number().min(0).max(100), taxLabel: optional(40), serviceChargeRate: z.coerce.number().min(0).max(100),
  taxRegistrationNumber: optional(60), ntn: optional(60), receiptFooterNote: optional(240),
  acceptedPaymentMethods: z.array(z.enum(PAYMENT_METHODS)).min(1, "Choose at least one way to pay."),
  bankAccountTitle: optional(80), bankIban: optional(60), easypaisaNumber: optional(30), jazzcashNumber: optional(30),
  deliveryEnabled: z.boolean(), deliveryFee: z.coerce.number().min(0).max(1_000_000), deliveryMinimum: z.coerce.number().min(0).max(1_000_000),
});
type Details = z.infer<typeof detailsSchema>;

function isTimezone(value: string) {
  try { return !!new Intl.DateTimeFormat("en", { timeZone: value }); } catch { return false; }
}

export const COPY_PARTS = {
  menu: "Menu, sizes and extras", recipes: "Recipes", stations: "Kitchen stations", tables: "Table layout", roles: "Custom roles", ingredients: "Ingredient list, without stock", suppliers: "Supplier contacts, without balances", loyalty: "Loyalty rules and levels", delivery: "Delivery charges",
} as const;
type CopyPart = keyof typeof COPY_PARTS;

const createSchema = detailsSchema.extend({
  kind: z.enum(["BRANCH", "WAREHOUSE"]).default("BRANCH"),
  slug: z.string().trim().max(SLUG_MAX).default(""),
  opensOn: day,
  managerId: z.string().max(40).transform((v) => v || null).nullish(),
  copyFrom: z.string().max(40).transform((v) => v || null).nullish(),
  copy: z.array(z.enum(Object.keys(COPY_PARTS) as [CopyPart, ...CopyPart[]])).default([]),
}).partial({ taxRate: true, serviceChargeRate: true, acceptedPaymentMethods: true, deliveryEnabled: true, deliveryFee: true, deliveryMinimum: true });

const BANK: (keyof Details)[] = ["bankAccountTitle", "bankIban", "easypaisaNumber", "jazzcashNumber"];

const restaurantFields = (d: Partial<Details>) => ({
  name: d.name, address: d.address, phone: d.phone, email: d.email, logoUrl: d.logoUrl, coverImageUrl: d.coverImageUrl, openingTime: d.openingTime, closingTime: d.closingTime, openingDays: d.openingDays,
  timezone: d.timezone, taxRate: d.taxRate, taxLabel: d.taxLabel, serviceChargeRate: d.serviceChargeRate, taxRegistrationNumber: d.taxRegistrationNumber, receiptFooterNote: d.receiptFooterNote,
  acceptedPaymentMethods: d.acceptedPaymentMethods, bankAccountTitle: d.bankAccountTitle, bankIban: d.bankIban, easypaisaNumber: d.easypaisaNumber, jazzcashNumber: d.jazzcashNumber,
});
const branchFields = (d: Partial<Details>) => ({
  code: d.code, city: d.city, province: d.province, country: d.country, region: d.region, mapUrl: d.mapUrl, latitude: d.latitude, longitude: d.longitude, whatsapp: d.whatsapp, ntn: d.ntn,
  holidays: d.holidays as Prisma.InputJsonValue | undefined,
});

function assertBank(actor: OrgActor, input: Partial<Details>, before: Record<string, unknown> = {}) {
  if (!BANK.some((key) => input[key] !== undefined && (input[key] || null) !== (before[key] || null))) return;
  if (!isOrganizationOwner(actor)) throw new ForbiddenError("Only the organization owner can change where guests send money.");
  assertFreshLogin(actor);
}

async function assertCode(tx: Db, organizationId: string, code: string, exceptId?: string) {
  const taken = await tx.branch.findFirst({ where: { organizationId, code: { equals: code, mode: "insensitive" }, NOT: { restaurantId: exceptId ?? "" } }, select: { restaurantId: true } });
  if (taken) throw new ConflictError(`The code ${code} is already used.`, { code: ["Choose another code."] });
}

/** Somebody who no longer manages a branch gives up the Branch Manager role there. Other roles and branches stay. */
async function endManaging(tx: Db, actor: OrgActor, organizationId: string, branchId: string, userId: string) {
  const grants = await tx.organizationGrant.findMany({ where: { organizationId, userId, revokedAt: null, role: "BRANCH_MANAGER", scope: "BRANCHES", branchIds: { has: branchId } } });
  for (const grant of grants) {
    const left = grant.branchIds.filter((other) => other !== branchId);
    await tx.organizationGrant.update({ where: { id: grant.id }, data: left.length ? { branchIds: left } : { revokedAt: new Date(), revokedBy: actor.name } });
  }
  if (grants.length) await announceAccess(tx, userId);
}

/** The manager gets access to the branch when they do not work there already. */
async function setManager(tx: Db, actor: OrgActor, branchId: string, userId: string | null) {
  const branch = await tx.branch.findUniqueOrThrow({ where: { restaurantId: branchId }, select: { managerId: true, organizationId: true, region: true } });
  if (branch.managerId === userId) return;
  if (branch.managerId) await endManaging(tx, actor, branch.organizationId, branchId, branch.managerId);
  if (userId) {
    const person = await tx.user.findFirst({
      where: { id: userId, isActive: true, OR: [{ restaurant: { branch: { organizationId: branch.organizationId } } }, { organizationGrants: { some: { organizationId: branch.organizationId, revokedAt: null } } }] },
      select: { name: true, role: true, restaurantId: true },
    });
    if (!person) throw new NotFoundError("That employee does not work in this organization.");
    const grants = await tx.organizationGrant.findMany({ where: { userId, organizationId: branch.organizationId, endsAt: null, ...activeGrant() } });
    const runsBranch = (key: string) => { const role = orgRole(key); return !!role && !role.readOnly && role.rank >= ORG_ROLES.BRANCH_MANAGER.rank; };
    const hasAccess = (person.restaurantId === branchId && ["OWNER", "MANAGER"].includes(person.role)) || grants.some((g) => runsBranch(g.role) && covers(g, { restaurantId: branchId, region: branch.region, organizationId: branch.organizationId }));
    if (!hasAccess) {
      await tx.organizationGrant.create({ data: { organizationId: branch.organizationId, userId, role: "BRANCH_MANAGER", scope: "BRANCHES", branchIds: [branchId], createdBy: actor.name } });
    }
    await logOrganization(tx, actor, { branchId, kind: "STAFF", action: `${person.name} became the branch manager`, refId: userId });
  } else await logOrganization(tx, actor, { branchId, kind: "STAFF", action: "Removed the branch manager" });
  await tx.branch.update({ where: { restaurantId: branchId }, data: { managerId: userId } });
}

const STATIONS = [
  { name: "Main Kitchen", code: "MAIN", color: "#f97316", sortOrder: 1 },
  { name: "Bar & Beverages", code: "BAR", color: "#0ea5e9", sortOrder: 2 },
];

/** Copies set-up only. Orders, payments, stock, customers and balances never move with it. */
async function copySetup(tx: Db, actor: OrgActor, sourceId: string, target: { id: string; name: string }, parts: CopyPart[]) {
  const organizationId = actor.organization.id;
  const restaurantId = target.id;
  const wants = (part: CopyPart) => parts.includes(part);
  if (wants("stations")) {
    const rows = await tx.kitchenStation.findMany({ where: { restaurantId: sourceId, isActive: true } });
    await tx.kitchenStation.createMany({ data: rows.map(({ name, code, color, sortOrder }) => ({ restaurantId, name, code, color, sortOrder })) });
  }
  if (!(await tx.kitchenStation.count({ where: { restaurantId } }))) await tx.kitchenStation.createMany({ data: STATIONS.map((s) => ({ ...s, restaurantId })) });
  if (wants("ingredients")) {
    const rows = await tx.ingredient.findMany({ where: { restaurantId: sourceId, isActive: true }, select: { id: true } });
    await shareIngredients(tx, organizationId, sourceId, restaurantId, rows.map((r) => r.id));
  }
  if (wants("menu")) await copyMenu(tx, organizationId, sourceId, target, wants("recipes"));
  if (wants("suppliers")) await shareSuppliers(tx, organizationId, sourceId, restaurantId);
  if (wants("tables")) {
    const [rows, source] = await Promise.all([
      tx.table.findMany({ where: { restaurantId: sourceId, isActive: true } }),
      tx.restaurant.findUniqueOrThrow({ where: { id: sourceId }, select: { floorZonesLayout: true } }),
    ]);
    // Every table gets its own QR code.
    await tx.table.createMany({ data: rows.map(({ number, name, capacity, zone, posX, posY, rotation, shape, isPlaced }) => ({ restaurantId, number, name, capacity, zone, posX, posY, rotation, shape, isPlaced })) });
    if (source.floorZonesLayout) await tx.restaurant.update({ where: { id: restaurantId }, data: { floorZonesLayout: source.floorZonesLayout } });
  }
  if (wants("roles")) {
    const rows = await tx.customRole.findMany({ where: { restaurantId: sourceId, isActive: true } });
    await tx.customRole.createMany({ data: rows.map(({ name, description, baseRole, color, icon, landingRoute, scope, permissions }) => ({ restaurantId, name, description, baseRole, color, icon, landingRoute, scope, permissions: permissions as Prisma.InputJsonValue })) });
  }
  if (wants("loyalty")) {
    const [program, levels] = await Promise.all([tx.loyaltyProgram.findUnique({ where: { restaurantId: sourceId } }), tx.membershipLevel.findMany({ where: { restaurantId: sourceId, isActive: true } })]);
    if (program) await tx.loyaltyProgram.create({ data: { restaurantId, settings: program.settings as Prisma.InputJsonValue } });
    await tx.membershipLevel.createMany({ data: levels.map(({ id: _id, restaurantId: _r, createdAt: _c, updatedAt: _u, benefits, ...level }) => { void [_id, _r, _c, _u]; return { ...level, restaurantId, benefits: benefits as Prisma.InputJsonValue }; }) });
  }
  if (wants("delivery")) {
    const row = await tx.deliverySettings.findUnique({ where: { restaurantId: sourceId } });
    if (row) await tx.deliverySettings.create({ data: { restaurantId, isEnabled: row.isEnabled, defaultFee: row.defaultFee, minOrderAmount: row.minOrderAmount, freeDeliveryThreshold: row.freeDeliveryThreshold, estimatedMinutes: row.estimatedMinutes, availableHours: row.availableHours, paymentOptions: row.paymentOptions } });
  }
}

const MAX_BRANCHES = 200;

export async function createBranch(actor: OrgActor, input: z.infer<typeof createSchema>) {
  const { kind, slug, opensOn, managerId, copyFrom, copy, ...details } = input;
  assertBank(actor, details);
  const source = copyFrom ? actor.at(copyFrom) : null;
  const opensLater = !!opensOn && opensOn > new Date().toISOString().slice(0, 10);
  const wantedSlug = slugify(slug || `${actor.organization.slug}-${details.city || details.name}`).slice(0, SLUG_MAX);
  const problem = slugProblem(wantedSlug);
  if (problem) throw new ConflictError(problem, { slug: [problem] });
  const hasDelivery = await deliveryReady();

  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const existing = await tx.branch.count({ where: { organizationId: actor.organization.id } });
    if (existing >= MAX_BRANCHES) throw new ConflictError(`An organization can have ${MAX_BRANCHES} branches.`);
    await assertCode(tx, actor.organization.id, details.code);
    await claimAddress(tx, wantedSlug);
    const main = await tx.restaurant.findFirstOrThrow({ where: { branch: { organizationId: actor.organization.id, isMain: true } }, select: { id: true, subscriptionTier: true, subscriptionStatus: true } });
    const restaurant = await tx.restaurant.create({
      data: { ...restaurantFields(details), name: details.name, slug: wantedSlug, currency: actor.organization.currency, subscriptionTier: main.subscriptionTier, subscriptionStatus: main.subscriptionStatus, isActive: true, ...(kind === "WAREHOUSE" && { onlineBookingEnabled: false, waitlistEnabled: false, publicReviewsEnabled: false, aiMenuEnabled: false }) },
    });
    await inheritDemo(tx, main.id, restaurant.id);
    await tx.branch.create({
      data: { ...branchFields(details), code: details.code, restaurantId: restaurant.id, organizationId: actor.organization.id, kind, status: opensLater ? "SCHEDULED" : "ACTIVE", opensOn: opensOn ? new Date(opensOn) : null },
    });
    if (kind === "BRANCH") {
      await copySetup(tx, actor, source?.id ?? "", restaurant, source ? copy : []);
      await inheritSettings(tx, actor.organization.id, restaurant.id);
      await saveDelivery(tx, restaurant.id, details);
    } else {
      if (source && copy.includes("ingredients")) await copySetupForWarehouse(tx, actor, source.id, restaurant.id, copy);
      await tx.deliverySettings.create({ data: { restaurantId: restaurant.id, isEnabled: false } });
      await tx.inventorySettings.create({ data: { restaurantId: restaurant.id, enabled: true, enabledAt: new Date() } });
    }
    if (hasDelivery && details.latitude != null && details.longitude != null) {
      await tx.deliveryConfig.upsert({ where: { restaurantId: restaurant.id }, create: { restaurantId: restaurant.id, pickupLat: details.latitude, pickupLng: details.longitude }, update: { pickupLat: details.latitude, pickupLng: details.longitude } });
    }
    if (managerId) await setManager(tx, actor, restaurant.id, managerId);
    await logOrganization(tx, actor, { branchId: restaurant.id, kind: "BRANCH", action: `Opened ${kind === "WAREHOUSE" ? "the warehouse" : "the branch"} ${details.name}`, details: { code: details.code, copiedFrom: source?.name ?? null, parts: source ? copy : [] } });
    return { id: restaurant.id, slug: restaurant.slug };
  }, { timeout: 110_000, maxWait: 15_000 });
}

async function copySetupForWarehouse(tx: Db, actor: OrgActor, sourceId: string, targetId: string, copy: CopyPart[]) {
  const rows = await tx.ingredient.findMany({ where: { restaurantId: sourceId, isActive: true }, select: { id: true } });
  await shareIngredients(tx, actor.organization.id, sourceId, targetId, rows.map((r) => r.id));
  if (copy.includes("suppliers")) await shareSuppliers(tx, actor.organization.id, sourceId, targetId);
}

async function saveDelivery(tx: Db, restaurantId: string, input: Partial<Details>) {
  const data = { isEnabled: input.deliveryEnabled, defaultFee: input.deliveryFee, minOrderAmount: input.deliveryMinimum };
  if (Object.values(data).every((v) => v === undefined)) return;
  await tx.deliverySettings.upsert({ where: { restaurantId }, create: { restaurantId, ...data }, update: data });
}

const ACTIONS: Record<BranchStatus, string> = { ACTIVE: "Opened", CLOSED: "Closed for now", SUSPENDED: "Suspended", SCHEDULED: "Planned", ARCHIVED: "Archived" };

/** What still has to be finished before a branch can be put away. */
async function openWork(tx: Db, branchId: string) {
  const [orders, transfers, funds, requests] = await Promise.all([
    tx.order.count({ where: { restaurantId: branchId, status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
    tx.stockTransfer.count({ where: { OR: [{ fromId: branchId }, { toId: branchId }], status: { notIn: FINISHED } } }),
    tx.branchFundsTransfer.count({ where: { OR: [{ fromId: branchId }, { toId: branchId }], status: { in: ["REQUESTED", "SENT", "DISPUTED"] } } }),
    tx.purchaseRequest.count({ where: { restaurantId: branchId, status: { in: ["PENDING", "APPROVED", "ORDERED"] } } }),
  ]);
  return Object.entries({ "open orders": orders, "stock transfers": transfers, "money transfers": funds, "purchase requests": requests }).filter(([, count]) => count > 0).map(([name, count]) => `${count} ${name}`);
}

async function setStatus(actor: OrgActor, branchId: string, status: BranchStatus, note: string | null, opensOn?: string | null) {
  const branch = actor.at(branchId, "org.branches");
  await prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const current = await tx.branch.findUniqueOrThrow({ where: { restaurantId: branchId } });
    const planning = status === "SCHEDULED" && current.status === "CLOSED" && !!opensOn;
    if (!planning && !NEXT_STATUS[current.status as BranchStatus]?.includes(status)) throw new ConflictError(`${branch.name} is already ${BRANCH_STATUSES[current.status as BranchStatus]?.label.toLowerCase()}.`);
    if (branch.isMain && (status === "ARCHIVED" || status === "SUSPENDED")) throw new ConflictError("The main branch holds the shared menu and cannot be put away. Close it for now instead.");
    if (status === "ARCHIVED") {
      const left = await openWork(tx, branchId);
      if (left.length) throw new ConflictError(`Finish these first: ${left.join(", ")}.`);
    }
    await tx.branch.update({ where: { restaurantId: branchId }, data: { status, statusNote: note, ...(status === "SCHEDULED" && opensOn ? { opensOn: new Date(opensOn) } : {}) } });
    await tx.restaurant.update({ where: { id: branchId }, data: { isActive: isOperating(status) } });
    await logOrganization(tx, actor, { branchId, kind: "BRANCH", action: `${ACTIONS[status]}: ${branch.name}`, details: { before: current.status, after: status, note } });
  });
}

/** Opens planned branches when their day comes, by their own calendar. */
export async function openPlannedBranches(now = new Date()) {
  const due = await prisma.branch.findMany({ where: { status: "SCHEDULED", opensOn: { lte: new Date(now.getTime() + 14 * 3_600_000) } }, select: { restaurantId: true, organizationId: true, opensOn: true, restaurant: { select: { name: true, timezone: true } } } });
  let opened = 0;
  for (const branch of due) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: branch.restaurant.timezone }).format(now);
    if (branch.opensOn!.toISOString().slice(0, 10) > today) continue;
    const { count } = await prisma.branch.updateMany({ where: { restaurantId: branch.restaurantId, status: "SCHEDULED" }, data: { status: "ACTIVE" } });
    if (count) await prisma.organizationEvent.create({ data: { organizationId: branch.organizationId, branchId: branch.restaurantId, kind: "BRANCH", action: `Opened as planned: ${branch.restaurant.name}` } });
    opened += count;
  }
  return opened;
}

export const branchesResource = {
  any: ["org.branches", "org.staff", "org.settings", "org.audit", "org.view"],
  read: async (actor) => {
    const mine = actor.where("org.branches", "org.staff", "org.settings", "org.audit", "org.view").map((b) => b.id);
    const [rows, delivery, people, counts] = await Promise.all([
      prisma.branch.findMany({ where: { restaurantId: { in: mine } }, include: { restaurant: true }, orderBy: [{ isMain: "desc" }, { code: "asc" }] }),
      prisma.deliverySettings.findMany({ where: { restaurantId: { in: mine } } }),
      prisma.user.findMany({ where: { isActive: true, role: { not: "SUPER_ADMIN" }, restaurant: { branch: { organizationId: actor.organization.id } } }, select: { id: true, name: true, role: true, restaurantId: true }, orderBy: { name: "asc" }, take: 2000 }),
      prisma.user.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: mine }, isActive: true }, _count: true }),
    ]);
    const showsBank = isOrganizationOwner(actor);
    // A manager can come from any branch, so whoever appoints one sees everybody. Others see their own branches.
    const staffed = new Set((actor.can("org.branches") ? actor.branches : actor.where("org.staff")).map((b) => b.id));
    return {
      organization: { name: actor.organization.name, slug: actor.organization.slug, currency: actor.organization.currency, publicPage: actor.organization.settings.publicPage },
      rows: rows.map(({ restaurant: r, ...b }) => {
        const d = delivery.find((x) => x.restaurantId === b.restaurantId);
        return {
          id: b.restaurantId, name: r.name, slug: r.slug, code: b.code, kind: b.kind, status: b.status, statusNote: b.statusNote, isMain: b.isMain, city: b.city, province: b.province, country: b.country, region: b.region, address: r.address, mapUrl: b.mapUrl,
          latitude: b.latitude, longitude: b.longitude, phone: r.phone, whatsapp: b.whatsapp, email: r.email, logoUrl: r.logoUrl, coverImageUrl: r.coverImageUrl, openingTime: r.openingTime, closingTime: r.closingTime, openingDays: r.openingDays,
          timezone: r.timezone, currency: r.currency, holidays: b.holidays, taxRate: Number(r.taxRate), taxLabel: r.taxLabel, serviceChargeRate: Number(r.serviceChargeRate), taxRegistrationNumber: r.taxRegistrationNumber, ntn: b.ntn, receiptFooterNote: r.receiptFooterNote,
          acceptedPaymentMethods: r.acceptedPaymentMethods, opensOn: b.opensOn, managerId: b.managerId, manager: people.find((p) => p.id === b.managerId)?.name ?? null, staff: counts.find((c) => c.restaurantId === b.restaurantId)?._count ?? 0,
          deliveryEnabled: d?.isEnabled ?? true, deliveryFee: Number(d?.defaultFee ?? 0), deliveryMinimum: Number(d?.minOrderAmount ?? 0),
          ...(showsBank ? { bankAccountTitle: r.bankAccountTitle, bankIban: r.bankIban, easypaisaNumber: r.easypaisaNumber, jazzcashNumber: r.jazzcashNumber } : {}),
          canEdit: actor.permissionsAt(b.restaurantId).includes("org.branches"), createdAt: b.createdAt,
        };
      }),
      people: people.filter((p) => staffed.has(p.restaurantId ?? "")), copyParts: COPY_PARTS, canCreate: actor.canEverywhere("org.branches"), showsBank,
    };
  },
  actions: {
    create: orgAction(["org.branches"], createSchema, async (actor, input) => {
      if (!actor.canEverywhere("org.branches")) throw new ForbiddenError("Only head office can open a branch.");
      return createBranch(actor, input);
    }),
    update: orgAction(["org.branches"], detailsSchema.partial().extend({ id, managerId: z.string().max(40).transform((v) => v || null).nullish() }), async (actor, { id: branchId, managerId, ...input }) => {
      const branch = actor.at(branchId, "org.branches");
      await prisma.$transaction(async (tx) => {
        const before = await tx.restaurant.findUniqueOrThrow({ where: { id: branchId } });
        assertBank(actor, input, before as unknown as Record<string, unknown>);
        if (input.code) await assertCode(tx, actor.organization.id, input.code, branchId);
        const change = restaurantFields(input);
        await guardSharedSettings(tx, branchId, change);
        await tx.restaurant.update({ where: { id: branchId }, data: change });
        await tx.branch.update({ where: { restaurantId: branchId }, data: branchFields(input) });
        if (branch.kind === "BRANCH") await saveDelivery(tx, branchId, input);
        if (managerId !== undefined) await setManager(tx, actor, branchId, managerId);
        const names = Object.keys(input).filter((key) => input[key as keyof typeof input] !== undefined && !BANK.includes(key as keyof Details));
        await logOrganization(tx, actor, { branchId, kind: "BRANCH", action: `Changed the details of ${branch.name}`, details: { fields: names } });
      });
    }),
    status: orgAction(["org.branches"], z.object({ id, status: z.enum(Object.keys(BRANCH_STATUSES) as [BranchStatus, ...BranchStatus[]]), note: optional(200), opensOn: day }), (actor, input) => setStatus(actor, input.id, input.status, input.note ?? null, input.opensOn)),
    suggest: orgAction(["org.branches"], z.object({ from: z.string().max(80) }), async (actor, input) => ({ code: suggestCode(input.from || "branch", (await readBranches(actor.organization.id)).map((b) => b.code)) })),
  },
} satisfies OrgResource;
