import "server-only";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { expiryStatus } from "@/lib/inventory/rules";
import { PACK_UNITS, UNITS, round, toBase, unitFactor, type PackSize } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import {
  action, id, imageUrl, money, optionalDate, optionalId, optionalText, quantity, seesCosts, text,
  type Actor, type Resource,
} from "./context";
import { getSettings, inTransaction, levelsOf, lockIngredient, receiveStock } from "./stock.service";

export function stockStatus(available: number, minimum: number) {
  if (available <= 0) return "Out of Stock";
  return available <= minimum ? "Low Stock" : "Available";
}

/** Every ingredient with its balances, the base for lists, alerts and reports. */
export async function ingredientRows(restaurantId: string, costs: boolean) {
  const [ingredients, settings] = await Promise.all([
    prisma.ingredient.findMany({
      where: { restaurantId },
      include: {
        category: true,
        supplier: { select: { name: true } },
        location: { select: { name: true } },
        batches: { where: { remaining: { not: 0 } }, include: { location: { select: { name: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    getSettings(prisma, restaurantId),
  ]);
  const now = new Date();
  return ingredients.map((item) => {
    const { onHand, expired, usable } = levelsOf(item.batches, now);
    const reserved = Number(item.reserved);
    const available = round(usable - reserved);
    const dated = item.batches.filter((b) => b.expiresAt && Number(b.remaining) > 0);
    const nextExpiry = dated.map((b) => b.expiresAt!).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
    const byLocation: Record<string, number> = {};
    for (const batch of item.batches) {
      const place = batch.location?.name ?? "Unassigned";
      byLocation[place] = round((byLocation[place] ?? 0) + Number(batch.remaining));
    }
    return {
      id: item.id,
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      description: item.description,
      imageUrl: item.imageUrl,
      categoryId: item.categoryId,
      category: item.category?.name ?? "Uncategorised",
      supplierId: item.supplierId,
      supplier: item.supplier?.name ?? null,
      locationId: item.locationId,
      location: item.location?.name ?? null,
      baseUnit: item.baseUnit,
      purchaseUnit: item.purchaseUnit,
      packSizes: item.packSizes as unknown as PackSize[],
      minimumStock: Number(item.minimumStock),
      reorderLevel: Number(item.reorderLevel),
      maximumStock: Number(item.maximumStock),
      reorderQuantity: Number(item.reorderQuantity),
      storageInstructions: item.storageInstructions,
      notes: item.notes,
      isActive: item.isActive,
      onHand,
      reserved,
      expired,
      available,
      status: stockStatus(available, Number(item.minimumStock)),
      nextExpiry,
      expiry: expiryStatus(nextExpiry, now, settings.expiryWarningDays),
      byLocation,
      unitCost: costs ? Number(item.averageCost) : null,
      value: costs ? round(onHand * Number(item.averageCost), 2) : null,
    };
  });
}

const packSizes = z
  .array(z.object({ unit: z.enum([...PACK_UNITS, "L", "ml", "kg", "g", "pc"]), quantity: quantity.refine((v) => v > 0) }))
  .max(10)
  .default([]);

const ingredientSchema = z.object({
  id: optionalId,
  name: text.min(2, "Name the ingredient.").max(80),
  sku: optionalText,
  barcode: optionalText,
  description: optionalText,
  imageUrl,
  categoryId: optionalId,
  supplierId: optionalId,
  locationId: optionalId,
  baseUnit: z.enum(["g", "ml", "pc"]),
  purchaseUnit: z.enum(UNITS as [string, ...string[]]),
  packSizes,
  // Levels and opening stock are entered in the purchase unit.
  minimumStock: quantity.default(0),
  reorderLevel: quantity.default(0),
  maximumStock: quantity.default(0),
  reorderQuantity: quantity.default(0),
  storageInstructions: optionalText,
  notes: optionalText,
  openingStock: quantity.default(0),
  purchasePrice: money.default(0),
  purchaseQuantity: quantity.default(0),
  extraCost: money.default(0),
  batchNumber: optionalText,
  manufacturedAt: optionalDate,
  expiresAt: optionalDate,
});

async function assertOwnLinks(restaurantId: string, input: { categoryId: string | null; supplierId: string | null; locationId: string | null }) {
  const checks = [
    input.categoryId && prisma.inventoryCategory.findFirst({ where: { id: input.categoryId, restaurantId } }),
    input.supplierId && prisma.supplier.findFirst({ where: { id: input.supplierId, restaurantId } }),
    input.locationId && prisma.storageLocation.findFirst({ where: { id: input.locationId, restaurantId } }),
  ];
  const found = await Promise.all(checks.map((c) => c || Promise.resolve(true)));
  if (found.some((row) => !row)) throw new NotFoundError("Category, supplier or location not found.");
}

async function saveIngredient(actor: Actor, input: z.infer<typeof ingredientSchema>) {
  const { restaurantId } = actor;
  await assertOwnLinks(restaurantId, input);
  const factor = unitFactor(input.purchaseUnit, input.baseUnit, input.packSizes);
  const inBase = (value: number) => round(value * factor);
  const data = {
    name: input.name,
    sku: input.sku,
    barcode: input.barcode,
    description: input.description,
    imageUrl: input.imageUrl,
    categoryId: input.categoryId,
    supplierId: input.supplierId,
    locationId: input.locationId,
    purchaseUnit: input.purchaseUnit,
    packSizes: input.packSizes,
    minimumStock: inBase(input.minimumStock),
    reorderLevel: inBase(input.reorderLevel),
    maximumStock: inBase(input.maximumStock),
    reorderQuantity: inBase(input.reorderQuantity),
    storageInstructions: input.storageInstructions,
    notes: input.notes,
  };
  const unitCost = input.purchaseQuantity
    ? round((input.purchasePrice + input.extraCost) / inBase(input.purchaseQuantity), 6)
    : 0;

  const clash = await prisma.ingredient.findFirst({
    where: {
      restaurantId,
      id: { not: input.id ?? undefined },
      OR: [{ name: { equals: input.name, mode: "insensitive" } }, ...(input.sku ? [{ sku: input.sku }] : [])],
    },
  });
  if (clash) throw new ConflictError("Another ingredient already uses that name or code.");

  return inTransaction(async (tx) => {
    let savedId = input.id;
    if (savedId) {
      // The base unit is fixed: every quantity on record is measured in it.
      const changed = await tx.ingredient.updateMany({ where: { id: savedId, restaurantId }, data });
      if (!changed.count) throw new NotFoundError("Ingredient not found.");
    } else {
      const created = await tx.ingredient.create({
        data: { ...data, restaurantId, baseUnit: input.baseUnit, averageCost: unitCost },
      });
      savedId = created.id;
      if (input.openingStock > 0) {
        await receiveStock(tx, await lockIngredient(tx, restaurantId, savedId), {
          type: "OPENING",
          quantity: toBase(input.openingStock, input.purchaseUnit, input.baseUnit, input.packSizes),
          unitCost,
          batchNumber: input.batchNumber,
          manufacturedAt: input.manufacturedAt,
          expiresAt: input.expiresAt,
          supplierId: input.supplierId,
          userName: actor.name,
        });
      }
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: actor.userId, action: `Saved ingredient ${input.name}`, entityType: "Inventory", entityId: savedId! });
    return { id: savedId };
  });
}

export const ingredientsResource: Resource = {
  permission: "inventory.view",
  read: async (actor, query) => {
    const { restaurantId } = actor;
    const historyId = query.get("history");
    if (historyId) {
      const item = await prisma.ingredient.findFirst({ where: { id: historyId, restaurantId } });
      if (!item) throw new NotFoundError("Ingredient not found.");
      const [movements, recipes, purchases] = await Promise.all([
        prisma.stockMovement.findMany({ where: { ingredientId: item.id }, orderBy: { createdAt: "desc" }, take: 50 }),
        prisma.recipeLine.findMany({ where: { ingredientId: item.id }, include: { recipe: true } }),
        prisma.purchaseOrderItem.findMany({
          where: { ingredientId: item.id },
          include: { purchaseOrder: { include: { supplier: { select: { name: true } } } } },
          orderBy: { purchaseOrder: { orderDate: "desc" } },
          take: 30,
        }),
      ]);
      const costs = seesCosts(actor);
      return {
        movements: movements.map((m) => ({
          id: m.id, type: m.type, quantity: Number(m.quantity), balance: Number(m.balanceAfter),
          reason: m.reason, by: m.userName, at: m.createdAt,
        })),
        usage: recipes.map((l) => ({
          id: l.id, recipe: [l.recipe.name, l.recipe.variantName, l.recipe.modifierName].filter(Boolean).join(" · "),
          quantity: Number(l.quantity),
        })),
        purchases: purchases.map((p) => ({
          id: p.id, number: p.purchaseOrder.number, supplier: p.purchaseOrder.supplier.name, at: p.purchaseOrder.orderDate,
          quantity: Number(p.quantity), unit: p.unit, price: costs ? Number(p.unitPrice) : null,
        })),
      };
    }
    const [rows, categories, locations, suppliers] = await Promise.all([
      ingredientRows(restaurantId, seesCosts(actor)),
      prisma.inventoryCategory.findMany({ where: { restaurantId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
      prisma.storageLocation.findMany({ where: { restaurantId }, orderBy: { name: "asc" } }),
      prisma.supplier.findMany({ where: { restaurantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    return { rows, categories, locations, suppliers };
  },
  actions: {
    save: action("inventory.manage", ingredientSchema, saveIngredient),
    setActive: action("inventory.manage", z.object({ id, isActive: z.boolean() }), async ({ restaurantId }, input) => {
      await prisma.ingredient.updateMany({ where: { id: input.id, restaurantId }, data: { isActive: input.isActive } });
    }),
  },
};

export const DEFAULT_CATEGORIES = [
  "Meat & Poultry", "Seafood", "Vegetables", "Fruits", "Dairy Products", "Bakery", "Rice & Grains", "Spices",
  "Oils & Sauces", "Beverages", "Frozen Items", "Desserts", "Packaging", "Cleaning Supplies", "Other",
];
export const DEFAULT_LOCATIONS = ["Main Store", "Kitchen Store", "Refrigerator", "Freezer", "Dry Storage"];

const categorySchema = z.object({
  id: optionalId,
  name: text.min(2, "Name the category.").max(60),
  description: optionalText,
  icon: text.max(30).default("Package"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#d97706"),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const categoriesResource: Resource = {
  permission: "inventory.view",
  read: async (actor) => {
    const { restaurantId } = actor;
    const [categories, locations, rows] = await Promise.all([
      prisma.inventoryCategory.findMany({ where: { restaurantId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
      prisma.storageLocation.findMany({ where: { restaurantId }, orderBy: { name: "asc" } }),
      ingredientRows(restaurantId, seesCosts(actor)),
    ]);
    return {
      categories: categories.map((c) => {
        const own = rows.filter((r) => r.categoryId === c.id && r.isActive);
        return { ...c, count: own.length, value: seesCosts(actor) ? round(own.reduce((sum, r) => sum + (r.value ?? 0), 0), 2) : null };
      }),
      locations: locations.map((l) => ({
        ...l,
        stock: rows.flatMap((r) => (r.byLocation[l.name] ? [{ id: r.id, name: r.name, quantity: r.byLocation[l.name], baseUnit: r.baseUnit }] : [])),
      })),
    };
  },
  actions: {
    save: action("inventory.manage", categorySchema, async ({ restaurantId }, { id: rowId, ...data }) => {
      if (rowId) await prisma.inventoryCategory.updateMany({ where: { id: rowId, restaurantId }, data });
      else await prisma.inventoryCategory.create({ data: { ...data, restaurantId } });
    }),
    remove: action("inventory.manage", z.object({ id }), async ({ restaurantId }, input) => {
      const used = await prisma.ingredient.count({ where: { restaurantId, categoryId: input.id } });
      if (used) throw new ConflictError("Move its ingredients to another category first.");
      await prisma.inventoryCategory.deleteMany({ where: { id: input.id, restaurantId } });
    }),
    saveLocation: action("inventory.manage", z.object({ id: optionalId, name: text.min(2).max(60), isActive: z.boolean().default(true) }), async ({ restaurantId }, { id: rowId, ...data }) => {
      if (rowId) await prisma.storageLocation.updateMany({ where: { id: rowId, restaurantId }, data });
      else await prisma.storageLocation.create({ data: { ...data, restaurantId } });
    }),
    addDefaults: action("inventory.manage", z.object({}), async ({ restaurantId }) => {
      await prisma.inventoryCategory.createMany({
        data: DEFAULT_CATEGORIES.map((name, sortOrder) => ({ restaurantId, name, sortOrder })),
        skipDuplicates: true,
      });
      await prisma.storageLocation.createMany({ data: DEFAULT_LOCATIONS.map((name) => ({ restaurantId, name })), skipDuplicates: true });
    }),
  },
};
