import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ConflictError, NotFoundError } from "@/lib/errors";
import {
  describeChange, DISH_FIELD_KEYS, isDishField, mergeDish, newPrice, overriddenFields, PRICE_MODES, sameValue,
  type DishField, type DishValues, type MenuChange, type PriceMode, type PublishMode,
} from "@/lib/organization/menu";
import { newId } from "@/lib/new-id";
import { prisma } from "@/lib/prisma";
import { shareRecipes } from "./catalogue.service";
import { id, lockOrganization, logOrganization, orgAction, type OrgActor, type OrgBranch, type OrgResource } from "./context";
import { organizationReady } from "./ready";

type Db = Prisma.TransactionClient;
const TX = { timeout: 110_000, maxWait: 10_000 };

const dishInclude = {
  category: { select: { id: true, name: true } }, kitchenStation: { select: { code: true } },
  variants: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }, modifiers: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
} satisfies Prisma.MenuItemInclude;
type Dish = Prisma.MenuItemGetPayload<{ include: typeof dishInclude }>;

const valuesOf = (dish: Dish): DishValues => ({
  name: dish.name, description: dish.description, basePrice: Number(dish.basePrice), imageUrl: dish.imageUrl, allergens: dish.allergens, spiceLevel: dish.spiceLevel,
  prepTimeMinutes: dish.prepTimeMinutes, isVegetarian: dish.isVegetarian, isVegan: dish.isVegan, isGlutenFree: dish.isGlutenFree, isFeatured: dish.isFeatured, sortOrder: dish.sortOrder,
  category: dish.category.name, station: dish.kitchenStation?.code ?? null,
  variants: dish.variants.map((v) => ({ name: v.name, priceDelta: Number(v.priceDelta), isDefault: v.isDefault })),
  modifiers: dish.modifiers.map((m) => ({ groupName: m.groupName, name: m.name, priceDelta: Number(m.priceDelta), isRequired: m.isRequired, maxSelect: m.maxSelect })),
});

interface BranchMenu { id: string; name: string }

async function readMenu(db: Db, restaurantId: string) {
  const [dishes, categories, stations] = await Promise.all([
    db.menuItem.findMany({ where: { restaurantId }, include: dishInclude, orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }, { name: "asc" }] }),
    db.menuCategory.findMany({ where: { restaurantId } }),
    db.kitchenStation.findMany({ where: { restaurantId }, select: { id: true, code: true } }),
  ]);
  return { dishes, categories, stations: new Map(stations.map((s) => [s.code, s.id])) };
}
type Menu = Awaited<ReturnType<typeof readMenu>>;

/** Saves the chosen values of one dish. Sizes and extras are matched by name, so a price change keeps their ids. */
async function saveDish(tx: Db, dish: Dish, next: Partial<DishValues>, menu: Menu, categoryId: (name: string) => Promise<string>) {
  const { category, station, variants, modifiers, ...plain } = next;
  const data: Prisma.MenuItemUncheckedUpdateInput = { ...plain, spiceLevel: plain.spiceLevel as Dish["spiceLevel"] | undefined };
  if (category !== undefined) data.categoryId = await categoryId(category);
  if (station !== undefined) data.kitchenStationId = station ? menu.stations.get(station) ?? null : null;
  if (Object.values(data).some((v) => v !== undefined)) await tx.menuItem.update({ where: { id: dish.id }, data });
  if (variants) {
    const rows = variants.map((v, sortOrder) => ({ name: v.name, priceDelta: v.priceDelta, isDefault: !!v.isDefault, sortOrder }));
    await tx.menuItemVariant.deleteMany({ where: { menuItemId: dish.id, name: { notIn: rows.map((r) => r.name) } } });
    for (const row of rows) {
      const own = dish.variants.find((v) => v.name === row.name);
      if (own) await tx.menuItemVariant.update({ where: { id: own.id }, data: row });
      else await tx.menuItemVariant.create({ data: { ...row, menuItemId: dish.id } });
    }
  }
  if (modifiers) {
    const rows = modifiers.map((m, sortOrder) => ({ groupName: m.groupName!, name: m.name, priceDelta: m.priceDelta, isRequired: !!m.isRequired, maxSelect: m.maxSelect ?? 1, sortOrder }));
    const gone = dish.modifiers.filter((m) => !rows.some((r) => r.name === m.name && r.groupName === m.groupName)).map((m) => m.id);
    if (gone.length) await tx.menuItemModifier.deleteMany({ where: { id: { in: gone } } });
    for (const row of rows) {
      const own = dish.modifiers.find((m) => m.name === row.name && m.groupName === row.groupName);
      if (own) await tx.menuItemModifier.update({ where: { id: own.id }, data: row });
      else await tx.menuItemModifier.create({ data: { ...row, menuItemId: dish.id } });
    }
  }
}

interface PublishInput { dishIds?: string[]; mode: PublishMode; fields?: DishField[]; recipes: boolean }

/** Brings the chosen dishes of one branch to another. With `save` off it only tells what would change. */
async function publishTo(tx: Db, organizationId: string, source: Menu, sourceId: string, target: BranchMenu, input: PublishInput, save: boolean): Promise<MenuChange[]> {
  const [menu, links] = await Promise.all([
    readMenu(tx, target.id),
    tx.sharedRecord.findMany({ where: { restaurantId: target.id, kind: { in: ["DISH", "CATEGORY"] } } }),
  ]);
  const linkOf = (kind: string, sourceRecord: string) => links.find((l) => l.kind === kind && l.sourceId === sourceRecord);
  const changes: MenuChange[] = [];
  const at = { branchId: target.id, branch: target.name };
  const wanted = input.dishIds ? source.dishes.filter((d) => input.dishIds!.includes(d.id)) : source.dishes;

  const categoryIds = new Map(menu.categories.map((c) => [c.name, c.id]));
  /** The branch's own category of that name, created from head office when it has none. */
  const categoryId = async (name: string) => {
    const known = categoryIds.get(name);
    if (known) return known;
    const original = source.categories.find((c) => c.name === name)!;
    const created = await tx.menuCategory.create({
      data: { restaurantId: target.id, name, description: original.description, imageUrl: original.imageUrl, sortOrder: original.sortOrder, isActive: original.isActive }, select: { id: true },
    });
    categoryIds.set(name, created.id);
    await tx.sharedRecord.createMany({ data: [{ organizationId, kind: "CATEGORY", sourceId: original.id, restaurantId: target.id, targetId: created.id, published: { name } }], skipDuplicates: true });
    return created.id;
  };

  const shared = new Map<string, string>();
  const created: { id: string; dish: Dish }[] = [];
  const claimed = new Set(links.filter((l) => l.kind === "DISH").map((l) => l.targetId));
  for (const dish of wanted) {
    const values = valuesOf(dish);
    const link = linkOf("DISH", dish.id);
    const linked = link && menu.dishes.find((d) => d.id === link.targetId);
    // A dish the branch deleted comes back only when somebody publishes that dish by name.
    if (link && !linked && !input.dishIds) continue;
    const own = linked ?? menu.dishes.find((d) => !claimed.has(d.id) && d.name.trim().toLowerCase() === dish.name.trim().toLowerCase());
    if (!own) {
      changes.push({ ...at, dish: dish.name, field: "NEW", before: null, after: values.basePrice });
      created.push({ id: newId(), dish });
      continue;
    }
    claimed.add(own.id);
    shared.set(dish.id, own.id);
    const current = valuesOf(own);
    const merged = mergeDish(values, current, (linked ? link!.published : {}) as Partial<DishValues>, { mode: input.mode, fields: input.fields, stations: new Set(menu.stations.keys()) });
    for (const field of Object.keys(merged.next) as DishField[]) changes.push({ ...at, dish: own.name, field, before: current[field], after: merged.next[field] });
    if (!save) continue;
    await saveDish(tx, own, merged.next, menu, categoryId);
    const published = merged.published as Prisma.InputJsonValue;
    if (link) await tx.sharedRecord.update({ where: { id: link.id }, data: { targetId: own.id, published, publishedAt: new Date() } });
    else await tx.sharedRecord.create({ data: { organizationId, kind: "DISH", sourceId: dish.id, restaurantId: target.id, targetId: own.id, published } });
  }
  if (!save) return changes;

  if (created.length) {
    const rows: Prisma.MenuItemCreateManyInput[] = [];
    for (const { id: itemId, dish } of created) {
      const { category, station, variants: _v, modifiers: _m, ...plain } = valuesOf(dish);
      void _v; void _m;
      rows.push({ ...plain, spiceLevel: dish.spiceLevel, id: itemId, restaurantId: target.id, categoryId: await categoryId(category), kitchenStationId: station ? menu.stations.get(station) ?? null : null, isAvailable: dish.isAvailable || dish.soldOutByStock });
      shared.set(dish.id, itemId);
    }
    await tx.menuItem.createMany({ data: rows });
    await tx.menuItemVariant.createMany({ data: created.flatMap(({ id: menuItemId, dish }) => dish.variants.map((v) => ({ menuItemId, name: v.name, priceDelta: v.priceDelta, isDefault: v.isDefault, sortOrder: v.sortOrder }))) });
    await tx.menuItemModifier.createMany({ data: created.flatMap(({ id: menuItemId, dish }) => dish.modifiers.map((m) => ({ menuItemId, groupName: m.groupName, name: m.name, priceDelta: m.priceDelta, isRequired: m.isRequired, maxSelect: m.maxSelect, sortOrder: m.sortOrder }))) });
    await tx.sharedRecord.deleteMany({ where: { kind: "DISH", restaurantId: target.id, sourceId: { in: created.map((c) => c.dish.id) } } });
    await tx.sharedRecord.createMany({ data: created.map(({ id: targetId, dish }) => ({ organizationId, kind: "DISH", sourceId: dish.id, restaurantId: target.id, targetId, published: valuesOf(dish) as unknown as Prisma.InputJsonValue })) });
  }
  if (input.recipes) await shareRecipes(tx, organizationId, sourceId, target.id, shared);
  return changes;
}

/** Used when a branch is opened as a copy of another. */
export async function copyMenu(tx: Db, organizationId: string, sourceId: string, target: BranchMenu, recipes: boolean) {
  return publishTo(tx, organizationId, await readMenu(tx, sourceId), sourceId, target, { mode: "KEEP", recipes }, true);
}

const ids = z.array(id).max(2000);
const branchIds = z.array(id).min(1, "Choose at least one branch.").max(200);
const fields = z.array(z.string().refine(isDishField)).transform((list) => list as DishField[]).optional();

const publishSchema = z.object({ kind: z.literal("PUBLISH"), branchIds, dishIds: ids.optional(), mode: z.enum(["KEEP", "REPLACE"]).default("KEEP"), fields, recipes: z.boolean().default(false) });
const priceSchema = z.object({
  kind: z.literal("PRICE"), branchIds, dishIds: ids.min(1, "Choose at least one dish."), mode: z.enum(Object.keys(PRICE_MODES) as [PriceMode, ...PriceMode[]]),
  value: z.coerce.number().min(-1_000_000).max(10_000_000), rounding: z.coerce.number().positive().max(1000).default(1),
});
const restoreSchema = z.object({ kind: z.literal("RESTORE"), branchIds, dishIds: ids.min(1), fields });
const updateSchema = z.discriminatedUnion("kind", [publishSchema, priceSchema, restoreSchema]);
type UpdateInput = z.infer<typeof updateSchema>;

const mainOf = (branches: OrgBranch[]) => {
  const main = branches.find((b) => b.isMain);
  if (!main) throw new NotFoundError("The organization has no main branch.");
  return main;
};

/** The dishes of a branch that stand for the given dishes of the main menu. */
async function dishesIn(tx: Db, branchId: string, mainId: string, dishIds: string[]) {
  if (branchId === mainId) return tx.menuItem.findMany({ where: { restaurantId: mainId, id: { in: dishIds } }, select: { id: true, name: true, basePrice: true } });
  const links = await tx.sharedRecord.findMany({ where: { kind: "DISH", restaurantId: branchId, sourceId: { in: dishIds } }, select: { targetId: true } });
  return tx.menuItem.findMany({ where: { restaurantId: branchId, id: { in: links.map((l) => l.targetId) } }, select: { id: true, name: true, basePrice: true } });
}

async function runUpdate(tx: Db, organizationId: string, branches: OrgBranch[], input: UpdateInput, save: boolean): Promise<MenuChange[]> {
  const main = mainOf(branches);
  const targets = branches.filter((b) => input.branchIds.includes(b.id) && b.kind === "BRANCH");
  const changes: MenuChange[] = [];
  if (input.kind === "PRICE") {
    for (const branch of targets) {
      const updates: { id: string; price: number }[] = [];
      for (const dish of await dishesIn(tx, branch.id, main.id, input.dishIds)) {
        const price = newPrice(Number(dish.basePrice), input);
        if (price === null) throw new ConflictError(`The new price of ${dish.name} in ${branch.name} is not possible.`);
        if (price === Number(dish.basePrice)) continue;
        updates.push({ id: dish.id, price });
        changes.push({ branchId: branch.id, branch: branch.name, dish: dish.name, field: "basePrice", before: Number(dish.basePrice), after: price });
      }
      if (save && updates.length) {
        await tx.$executeRaw`UPDATE "MenuItem" m SET "basePrice" = v.price, "updatedAt" = now() FROM unnest(${updates.map((u) => u.id)}::text[], ${updates.map((u) => u.price)}::numeric[]) AS v(id, price)
          WHERE m.id = v.id AND m."restaurantId" = ${branch.id}`;
      }
    }
    return changes;
  }
  const source = await readMenu(tx, main.id);
  for (const branch of targets.filter((b) => b.id !== main.id)) {
    const options: PublishInput = input.kind === "PUBLISH" ? input : { dishIds: input.dishIds, mode: "REPLACE", fields: input.fields, recipes: false };
    changes.push(...(await publishTo(tx, organizationId, source, main.id, branch, options, save)));
  }
  return changes;
}

const needs = (kind: UpdateInput["kind"]) => (kind === "PRICE" ? ("org.pricing" as const) : ("org.menu" as const));
const TITLES = { PUBLISH: "Published the menu", PRICE: "Changed prices", RESTORE: "Restored head office values" };
const MAX_KEPT = 5000;
const stored = (changes: MenuChange[]) => changes.slice(0, MAX_KEPT) as unknown as Prisma.InputJsonValue;

function check(actor: OrgActor, input: UpdateInput) {
  for (const branchId of input.branchIds) {
    const branch = actor.at(branchId, needs(input.kind));
    if (branch.kind !== "BRANCH") throw new ConflictError(`${branch.name} is a warehouse and has no menu.`);
  }
}

async function applyNow(actor: OrgActor, title: string, input: UpdateInput) {
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const changes = await runUpdate(tx, actor.organization.id, actor.branches, input, true);
    const update = await tx.menuUpdate.create({
      data: {
        organizationId: actor.organization.id, title, kind: input.kind, status: "APPLIED", branchIds: input.branchIds, input: input as Prisma.InputJsonValue, changes: stored(changes),
        appliedAt: new Date(), createdById: actor.userId, createdBy: actor.name,
      },
    });
    await logOrganization(tx, actor, ...input.branchIds.map((branchId) => ({ branchId, kind: "MENU", action: `${title} (${changes.filter((c) => c.branchId === branchId).length} changes)`, refId: update.id })));
    return { id: update.id, changes: changes.length };
  }, TX);
}

/** Applies planned updates whose time has come. Every screen that needs a price asks for this first. */
export async function runDueMenuUpdates(organizationId?: string, now = new Date()) {
  if (!(await organizationReady())) return 0;
  const due = await prisma.menuUpdate.findMany({ where: { status: "SCHEDULED", applyAt: { lte: now }, ...(organizationId && { organizationId }) }, orderBy: { applyAt: "asc" }, select: { id: true, organizationId: true }, take: 50 });
  for (const { id: updateId, organizationId: owner } of due) {
    try {
      await prisma.$transaction(async (tx) => {
        await lockOrganization(tx, owner);
        const update = await tx.menuUpdate.findFirst({ where: { id: updateId, status: "SCHEDULED" } });
        if (!update) return;
        const branches = (await tx.branch.findMany({ where: { organizationId: owner }, include: { restaurant: { select: { name: true } } } })).map((b) => ({ ...b, id: b.restaurantId, name: b.restaurant.name })) as unknown as OrgBranch[];
        const changes = await runUpdate(tx, owner, branches, updateSchema.parse(update.input), true);
        await tx.menuUpdate.update({ where: { id: updateId }, data: { status: "APPLIED", appliedAt: new Date(), changes: stored(changes) } });
        await tx.organizationEvent.createMany({ data: update.branchIds.map((branchId) => ({ organizationId: owner, branchId, kind: "MENU", action: `${update.title} (planned, ${changes.filter((c) => c.branchId === branchId).length} changes)`, refId: updateId, actorId: update.createdById, actorName: update.createdBy })) });
      }, TX);
    } catch (error) {
      await prisma.menuUpdate.updateMany({ where: { id: updateId, status: "SCHEDULED" }, data: { status: "FAILED", error: error instanceof Error ? error.message.slice(0, 300) : "Unknown" } });
    }
  }
  return due.length;
}

const CHECK_EVERY_MS = 15_000;
let nextCheck = 0;
/** Cheap enough to call before every price is read. */
export async function menuUpToDate() {
  if (Date.now() < nextCheck) return;
  nextCheck = Date.now() + CHECK_EVERY_MS;
  await runDueMenuUpdates().catch((error) => console.error("[MENU_UPDATES]", error instanceof Error ? error.message : error));
}

const titled = z.object({ title: z.string().trim().max(120).default("") });
const overrideSchema = z.object({
  branchId: id, dishId: id, basePrice: z.coerce.number().positive().max(99_999_999).optional(), prepTimeMinutes: z.coerce.number().int().min(0).max(600).optional(),
  isAvailable: z.boolean().optional(), isFeatured: z.boolean().optional(),
});

export const menuResource = {
  any: ["org.menu", "org.pricing"],
  read: async (actor, query) => {
    await runDueMenuUpdates(actor.organization.id);
    const main = mainOf(actor.branches);
    const reach = actor.where("org.menu", "org.pricing").filter((b) => b.kind === "BRANCH");
    const [menu, links, targets, updates] = await Promise.all([
      readMenu(prisma, main.id),
      prisma.sharedRecord.findMany({ where: { organizationId: actor.organization.id, kind: "DISH", restaurantId: { in: reach.map((b) => b.id) } }, select: { sourceId: true, targetId: true, restaurantId: true, published: true } }),
      prisma.menuItem.findMany({ where: { restaurantId: { in: reach.filter((b) => b.id !== main.id).map((b) => b.id) } }, include: dishInclude }),
      prisma.menuUpdate.findMany({ where: { organizationId: actor.organization.id }, orderBy: { createdAt: "desc" }, take: 60, omit: { input: true } }),
    ]);
    const wanted = query.get("update");
    const byId = new Map(targets.map((t) => [t.id, t]));
    const linked = new Set(links.map((l) => l.targetId));
    return {
      main: { id: main.id, name: main.name },
      branches: reach.map((b) => ({ id: b.id, name: b.name, code: b.code, status: b.status, isMain: b.isMain })),
      dishes: menu.dishes.map((dish) => ({
        id: dish.id, name: dish.name, category: dish.category.name, price: Number(dish.basePrice), available: dish.isAvailable, imageUrl: dish.imageUrl,
        branches: links.filter((l) => l.sourceId === dish.id).flatMap((link) => {
          const own = byId.get(link.targetId);
          return own ? [{
            branchId: link.restaurantId, price: Number(own.basePrice), available: own.isAvailable, prepTimeMinutes: own.prepTimeMinutes,
            overridden: overriddenFields(valuesOf(own), link.published as Partial<DishValues>),
            waiting: !sameValue({ ...valuesOf(dish), station: null }, { ...(link.published as unknown as DishValues), station: null }),
          }] : [];
        }),
      })),
      /** Dishes only a branch has. */
      local: targets.filter((t) => !linked.has(t.id)).map((t) => ({ id: t.id, name: t.name, branchId: t.restaurantId, price: Number(t.basePrice) })),
      updates: updates.map(({ changes, ...u }) => {
        const all = changes as unknown as MenuChange[];
        return { ...u, count: all.length, changes: u.id === wanted ? all.filter((c) => reach.some((b) => b.id === c.branchId)).slice(0, 1000).map(describeChange) : [] };
      }),
      can: { publish: actor.can("org.menu"), price: actor.can("org.pricing") },
    };
  },
  actions: {
    preview: orgAction(["org.menu", "org.pricing"], updateSchema, async (actor, input) => {
      check(actor, input);
      const changes = await runUpdate(prisma, actor.organization.id, actor.branches, input, false);
      return { total: changes.length, changes: changes.slice(0, 500).map(describeChange) };
    }),
    apply: orgAction(["org.menu", "org.pricing"], z.intersection(titled, updateSchema), async (actor, { title, ...input }) => {
      check(actor, input as UpdateInput);
      return applyNow(actor, title || TITLES[input.kind], input as UpdateInput);
    }),
    schedule: orgAction(["org.menu", "org.pricing"], z.intersection(titled.extend({ applyAt: z.coerce.date() }), updateSchema), async (actor, { title, applyAt, ...input }) => {
      check(actor, input as UpdateInput);
      if (applyAt.getTime() < Date.now() + 60_000) throw new ConflictError("Choose a time in the future.");
      const update = await prisma.menuUpdate.create({
        data: { organizationId: actor.organization.id, title: title || TITLES[input.kind], kind: input.kind, status: "SCHEDULED", branchIds: input.branchIds, input: input as Prisma.InputJsonValue, applyAt, createdById: actor.userId, createdBy: actor.name },
      });
      await logOrganization(prisma, actor, { kind: "MENU", action: `Planned: ${update.title}`, refId: update.id });
      return { id: update.id };
    }),
    cancel: orgAction(["org.menu", "org.pricing"], z.object({ id }), async (actor, input) => {
      const row = await prisma.menuUpdate.findFirst({ where: { id: input.id, organizationId: actor.organization.id } });
      if (!row) throw new NotFoundError("Update not found.");
      row.branchIds.forEach((branchId) => actor.at(branchId, needs(row.kind as UpdateInput["kind"])));
      const { count } = await prisma.menuUpdate.updateMany({ where: { id: row.id, status: "SCHEDULED" }, data: { status: "CANCELLED" } });
      if (!count) throw new ConflictError("This update has already run.");
      await logOrganization(prisma, actor, { kind: "MENU", action: `Cancelled: ${row.title}`, refId: row.id });
    }),
    override: orgAction(["org.menu", "org.pricing"], overrideSchema, async (actor, { branchId, dishId, ...values }) => {
      const branch = actor.at(branchId, values.basePrice === undefined ? "org.menu" : "org.pricing");
      await prisma.$transaction(async (tx) => {
        const [found] = await dishesIn(tx, branchId, mainOf(actor.branches).id, [dishId]);
        if (!found) throw new NotFoundError("That branch does not have this dish.");
        const before = await tx.menuItem.findUniqueOrThrow({ where: { id: found.id } });
        await tx.menuItem.update({ where: { id: found.id }, data: { ...values, ...(values.isAvailable === undefined ? {} : { soldOutByStock: false }) } });
        const changed = Object.entries(values).filter(([, v]) => v !== undefined).map(([key, v]) => ({ field: key, before: String(before[key as "basePrice"]), after: String(v) }));
        await logOrganization(tx, actor, { branchId, kind: "MENU", action: `Changed ${before.name} in ${branch.name}`, refId: found.id, details: changed });
      });
    }),
  },
} satisfies OrgResource;

export const publishableFields = DISH_FIELD_KEYS;
