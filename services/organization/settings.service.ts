import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import { ownSettingsOf, parseOrganizationSettings, SHARED_SETTING_KEYS, SHARED_SETTINGS, stateOf, touchedSettings, type SettingMode, type SharedSetting } from "@/lib/organization/settings";
import { prisma } from "@/lib/prisma";
import { id, isOrganizationOwner, lockOrganization, logOrganization, orgAction, requireEverywhere, type OrgActor, type OrgResource } from "./context";
import { forgetNeighbours } from "./people.service";
import { organizationReadyIn } from "./ready";

type Db = Prisma.TransactionClient;
type RestaurantRow = Record<string, unknown>;

const ALL_FIELDS = SHARED_SETTING_KEYS.flatMap((key) => [...SHARED_SETTINGS[key].fields]);
const select = Object.fromEntries(ALL_FIELDS.map((field) => [field, true])) as Prisma.RestaurantSelect;
const plain = (value: unknown) => (value && typeof value === "object" && "toNumber" in value ? Number(value) : value ?? null);
const fieldsOf = (row: RestaurantRow, keys: SharedSetting[]) =>
  Object.fromEntries(keys.flatMap((key) => SHARED_SETTINGS[key].fields.map((field) => [field, plain(row[field])])));

/**
 * Called before a branch saves its own settings. A locked setting is refused; changing a shared one makes it the branch's own.
 */
export async function guardSharedSettings(tx: Db, restaurantId: string, change: Record<string, unknown>) {
  if (!(await organizationReadyIn(tx))) return;
  const branch = await tx.branch.findUnique({ where: { restaurantId }, include: { organization: { select: { settings: true } }, restaurant: { select } } });
  if (!branch) return;
  const settings = parseOrganizationSettings(branch.organization.settings);
  const own = ownSettingsOf(branch.settings);
  const touched = touchedSettings(fieldsOf(branch.restaurant as RestaurantRow, SHARED_SETTING_KEYS), change);
  const locked = touched.filter((key) => stateOf(key, settings, own) === "LOCKED");
  if (locked.length) throw new ForbiddenError(`Head office decides this for all branches: ${locked.map((key) => SHARED_SETTINGS[key].label).join(", ")}.`);
  const taken = touched.filter((key) => stateOf(key, settings, own) === "INHERITED");
  if (taken.length) await tx.branch.update({ where: { restaurantId }, data: { settings: { own: [...own, ...taken] } } });
}

/** Writes the shared values into every branch that follows them. */
async function applyShared(tx: Db, organizationId: string, only?: string[]) {
  const organization = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
  const settings = parseOrganizationSettings(organization.settings);
  const branches = await tx.branch.findMany({ where: { organizationId, ...(only && { restaurantId: { in: only } }) }, select: { restaurantId: true, settings: true } });
  for (const branch of branches) {
    const own = ownSettingsOf(branch.settings);
    const keys = SHARED_SETTING_KEYS.filter((key) => ["INHERITED", "LOCKED"].includes(stateOf(key, settings, own)));
    const data = Object.fromEntries(keys.flatMap((key) => SHARED_SETTINGS[key].fields.filter((field) => field in settings.values).map((field) => [field, settings.values[field]])));
    if (Object.keys(data).length) await tx.restaurant.update({ where: { id: branch.restaurantId }, data: data as Prisma.RestaurantUpdateInput });
  }
}

/** A new branch takes over whatever head office shares. */
export const inheritSettings = (tx: Db, organizationId: string, restaurantId: string) => applyShared(tx, organizationId, [restaurantId]);

const modes = z.enum(["FREE", "SHARED", "LOCKED"]);
const shareSchema = z.object({
  modes: z.partialRecord(z.enum(SHARED_SETTING_KEYS as [SharedSetting, ...SharedSetting[]]), modes),
  /** The branch whose present values are shared. */
  sourceId: id,
});

async function affected(actor: OrgActor, next: Partial<Record<SharedSetting, SettingMode>>, sourceId: string) {
  const branches = await prisma.branch.findMany({ where: { organizationId: actor.organization.id }, select: { restaurantId: true, settings: true, restaurant: { select: { ...select, name: true } } } });
  const source = branches.find((b) => b.restaurantId === sourceId)!.restaurant as RestaurantRow;
  return branches.flatMap((branch) => {
    const own = ownSettingsOf(branch.settings);
    const changes = SHARED_SETTING_KEYS.filter((key) => next[key] === "LOCKED" || (next[key] === "SHARED" && !own.includes(key)))
      .flatMap((key) => SHARED_SETTINGS[key].fields.filter((f) => touchedSettings(branch.restaurant as RestaurantRow, { [f]: plain(source[f]) ?? "" }).length || String(plain((branch.restaurant as RestaurantRow)[f]) ?? "") !== String(plain(source[f]) ?? ""))
        .map((field) => ({ setting: SHARED_SETTINGS[key].label, field, before: plain((branch.restaurant as RestaurantRow)[field]), after: plain(source[field]) })));
    return changes.length ? [{ id: branch.restaurantId, name: branch.restaurant.name, changes }] : [];
  });
}

const rulesSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  logoUrl: z.union([z.literal(""), z.url().max(500), z.string().startsWith("/uploads/").max(500)]).optional(),
  publicPage: z.boolean().optional(),
  customers: z.object({ shared: z.boolean(), complaintAlerts: z.boolean(), complaintDays: z.coerce.number().int().min(1).max(365) }).partial().optional(),
  health: z.object({ quietMinutes: z.coerce.number().int().min(5).max(1440), waitingOperations: z.coerce.number().int().min(1).max(1000), alerts: z.boolean() }).partial().optional(),
  transfers: z.object({ separateApproval: z.boolean() }).partial().optional(),
  routing: z.object({ by: z.enum(["TIME", "DISTANCE", "FEE"]), maxWaiting: z.coerce.number().int().min(0).max(1000) }).partial().optional(),
  loyalty: z.object({ scope: z.enum(["BRANCH", "ORGANIZATION", "SELECTED"]), branchIds: z.array(id).max(200).default([]) }).optional(),
});

export const settingsResource = {
  any: ["org.settings"],
  read: async (actor) => {
    const rows = await prisma.branch.findMany({ where: { organizationId: actor.organization.id }, select: { restaurantId: true, settings: true, restaurant: { select } } });
    const { settings } = actor.organization;
    return {
      organization: { name: actor.organization.name, slug: actor.organization.slug, logoUrl: actor.organization.logoUrl, currency: actor.organization.currency, timezone: actor.organization.timezone },
      settings,
      shared: SHARED_SETTING_KEYS.map((key) => ({ key, ...SHARED_SETTINGS[key], mode: settings.modes[key] ?? "FREE", values: Object.fromEntries(SHARED_SETTINGS[key].fields.map((f) => [f, settings.values[f] ?? null])) })),
      branches: actor.where("org.settings").map((branch) => {
        const row = rows.find((r) => r.restaurantId === branch.id)!;
        const own = ownSettingsOf(row.settings);
        return { id: branch.id, name: branch.name, code: branch.code, states: Object.fromEntries(SHARED_SETTING_KEYS.map((key) => [key, stateOf(key, settings, own)])), values: fieldsOf(row.restaurant as RestaurantRow, SHARED_SETTING_KEYS) };
      }),
      canEdit: actor.canEverywhere("org.settings"), isOwner: isOrganizationOwner(actor),
    };
  },
  actions: {
    preview: orgAction(["org.settings"], shareSchema, async (actor, input) => {
      requireEverywhere(actor, "org.settings");
      actor.at(input.sourceId);
      return { branches: await affected(actor, input.modes, input.sourceId) };
    }),
    share: orgAction(["org.settings"], shareSchema, async (actor, input) => {
      requireEverywhere(actor, "org.settings");
      actor.at(input.sourceId);
      await prisma.$transaction(async (tx) => {
        await lockOrganization(tx, actor.organization.id);
        const [organization, source] = await Promise.all([
          tx.organization.findUniqueOrThrow({ where: { id: actor.organization.id } }),
          tx.restaurant.findUniqueOrThrow({ where: { id: input.sourceId }, select }),
        ]);
        const settings = parseOrganizationSettings(organization.settings);
        const keys = (Object.keys(input.modes) as SharedSetting[]).filter((key) => input.modes[key] !== "FREE");
        const next = { ...settings, modes: { ...settings.modes, ...input.modes }, values: { ...settings.values, ...fieldsOf(source as RestaurantRow, keys) } };
        await tx.organization.update({ where: { id: organization.id }, data: { settings: next as unknown as Prisma.InputJsonValue } });
        await applyShared(tx, organization.id);
        await logOrganization(tx, actor, { kind: "SETTINGS", action: "Changed the shared settings", details: { before: settings.modes, after: next.modes } });
      }, { timeout: 30_000, maxWait: 10_000 });
    }),
    /** Gives a branch back to head office's value. */
    follow: orgAction(["org.settings"], z.object({ branchId: id, setting: z.enum(SHARED_SETTING_KEYS as [SharedSetting, ...SharedSetting[]]) }), async (actor, input) => {
      const branch = actor.at(input.branchId, "org.settings");
      await prisma.$transaction(async (tx) => {
        const row = await tx.branch.findUniqueOrThrow({ where: { restaurantId: branch.id } });
        await tx.branch.update({ where: { restaurantId: branch.id }, data: { settings: { own: ownSettingsOf(row.settings).filter((key) => key !== input.setting) } } });
        await applyShared(tx, actor.organization.id, [branch.id]);
        await logOrganization(tx, actor, { branchId: branch.id, kind: "SETTINGS", action: `${SHARED_SETTINGS[input.setting].label} follows head office again` });
      });
    }),
    rules: orgAction(["org.settings"], rulesSchema, async (actor, { name, logoUrl, ...rules }) => {
      requireEverywhere(actor, "org.settings");
      if (rules.customers?.shared !== undefined && !isOrganizationOwner(actor)) throw new ForbiddenError("Only the organization owner decides whether branches share customers.");
      if (rules.loyalty && !isOrganizationOwner(actor)) throw new ForbiddenError("Only the organization owner decides where points count.");
      rules.loyalty?.branchIds.forEach((branchId) => actor.at(branchId));
      await prisma.$transaction(async (tx) => {
        await lockOrganization(tx, actor.organization.id);
        const row = await tx.organization.findUniqueOrThrow({ where: { id: actor.organization.id } });
        const settings = parseOrganizationSettings(row.settings);
        const next = {
          ...settings, publicPage: rules.publicPage ?? settings.publicPage, customers: { ...settings.customers, ...rules.customers },
          loyalty: rules.loyalty ?? settings.loyalty, routing: { ...settings.routing, ...rules.routing }, health: { ...settings.health, ...rules.health }, transfers: { ...settings.transfers, ...rules.transfers },
        };
        // Points can only follow a person whose records are joined.
        if (next.loyalty.scope !== "BRANCH" && !next.customers.shared) throw new ConflictError(rules.loyalty ? "Let the branches share customers first. Points follow the person who proved their phone or email." : "Points are shared between branches. Set the points back to each branch first.");
        if (name && !name.trim()) throw new ConflictError("Name the organization.");
        await tx.organization.update({ where: { id: row.id }, data: { name, logoUrl: logoUrl === undefined ? undefined : logoUrl || null, settings: next as unknown as Prisma.InputJsonValue } });
        await logOrganization(tx, actor, { kind: "SETTINGS", action: "Changed the organization rules", details: JSON.parse(JSON.stringify({ name, ...rules })) });
      });
      forgetNeighbours();
    }),
  },
} satisfies OrgResource;
