import "server-only";
import type { Ingredient, Prisma } from "@prisma/client";
import { ConflictError } from "@/lib/errors";
import { newId } from "@/lib/new-id";

type Db = Prisma.TransactionClient;

const same = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Finds the same ingredient in another branch and creates it there when it is missing: without stock, and with the same units.
 * An existing ingredient is matched by an earlier link, then its name, then its SKU, and only when it is counted in the same unit.
 */
export async function shareIngredients(tx: Db, organizationId: string, sourceId: string, targetId: string, ids: string[]) {
  const result = new Map<string, string>();
  if (!ids.length) return result;
  const [sources, existing, links] = await Promise.all([
    tx.ingredient.findMany({ where: { id: { in: ids }, restaurantId: sourceId }, include: { category: true } }),
    tx.ingredient.findMany({ where: { restaurantId: targetId }, select: { id: true, name: true, sku: true, baseUnit: true, isActive: true }, orderBy: [{ isActive: "desc" }, { createdAt: "asc" }] }),
    linksBetween(tx, "INGREDIENT", targetId, ids),
  ]);
  const categories = new Map((await tx.inventoryCategory.findMany({ where: { restaurantId: targetId } })).map((c) => [c.name.toLowerCase(), c.id]));
  const records: Prisma.SharedRecordCreateManyInput[] = [];
  for (const source of sources) {
    const linked = existing.find((e) => e.id === links.get(source.id));
    const match = linked ?? existing.find((e) => same(e.name, source.name)) ?? existing.find((e) => same(e.sku, source.sku));
    if (match && match.baseUnit !== source.baseUnit) {
      throw new ConflictError(`${source.name} is counted in ${source.baseUnit} here and in ${match.baseUnit} there. Use the same unit in both branches first.`);
    }
    const id = match?.id ?? (await copyIngredient(tx, source, targetId, categories)).id;
    if (!match) existing.push({ id, name: source.name, sku: source.sku, baseUnit: source.baseUnit, isActive: true });
    // Goods must not disappear in an ingredient that nobody can see.
    if (match && !match.isActive) await tx.ingredient.update({ where: { id }, data: { isActive: true } });
    result.set(source.id, id);
    if (!linked) records.push({ organizationId, kind: "INGREDIENT", sourceId: source.id, restaurantId: targetId, targetId: id, published: { name: source.name, baseUnit: source.baseUnit } });
  }
  // A link from another branch to the same ingredient may exist already. The first one stands.
  if (records.length) await tx.sharedRecord.createMany({ data: records, skipDuplicates: true });
  return result;
}

/** Links work both ways: stock may return to the branch the ingredient came from. */
async function linksBetween(tx: Db, kind: string, targetId: string, ids: string[]) {
  const rows = await tx.sharedRecord.findMany({ where: { kind, OR: [{ restaurantId: targetId, sourceId: { in: ids } }, { targetId: { in: ids } }] }, select: { sourceId: true, targetId: true, restaurantId: true } });
  const links = new Map<string, string>();
  for (const row of rows) {
    if (row.restaurantId === targetId) links.set(row.sourceId, row.targetId);
    else if (!links.has(row.targetId)) links.set(row.targetId, row.sourceId);
  }
  return links;
}

async function copyIngredient(tx: Db, source: Ingredient & { category: { name: string; description: string | null; icon: string; color: string; sortOrder: number } | null }, restaurantId: string, categories: Map<string, string>) {
  let categoryId: string | null = null;
  if (source.category) {
    const { name, description, icon, color, sortOrder } = source.category;
    categoryId = categories.get(name.toLowerCase()) ?? (await tx.inventoryCategory.create({ data: { restaurantId, name, description, icon, color, sortOrder } })).id;
    categories.set(name.toLowerCase(), categoryId);
  }
  return tx.ingredient.create({
    data: {
      restaurantId, categoryId, name: source.name, sku: source.sku, barcode: source.barcode, description: source.description, imageUrl: source.imageUrl, baseUnit: source.baseUnit,
      purchaseUnit: source.purchaseUnit, packSizes: source.packSizes as Prisma.InputJsonValue, minimumStock: source.minimumStock, reorderLevel: source.reorderLevel, maximumStock: source.maximumStock,
      reorderQuantity: source.reorderQuantity, storageInstructions: source.storageInstructions,
      // The purchase price is a starting value for costing. It moves with the branch's own purchases.
      averageCost: source.averageCost,
    },
    select: { id: true },
  });
}

/** Copies recipes of shared dishes. A recipe the branch already has stays as it is. */
export async function shareRecipes(tx: Db, organizationId: string, sourceId: string, targetId: string, dishes: Map<string, string>) {
  const recipes = await tx.recipe.findMany({ where: { restaurantId: sourceId, menuItemId: { in: [...dishes.keys()] } }, include: { lines: true } });
  if (!recipes.length) return 0;
  const own = await tx.recipe.findMany({ where: { restaurantId: targetId, menuItemId: { in: [...dishes.values()] } }, select: { menuItemId: true, variantName: true, modifierName: true } });
  const key = (r: { menuItemId: string | null; variantName: string; modifierName: string }) => `${r.menuItemId}|${r.variantName}|${r.modifierName}`;
  const taken = new Set(own.map(key));
  const missing = recipes.map((recipe) => ({ recipe, menuItemId: dishes.get(recipe.menuItemId!)! })).filter(({ recipe, menuItemId }) => !taken.has(key({ ...recipe, menuItemId })));
  const ingredients = await shareIngredients(tx, organizationId, sourceId, targetId, [...new Set(missing.flatMap(({ recipe }) => recipe.lines.map((l) => l.ingredientId)))]);
  const rows = missing.map(({ recipe, menuItemId }) => ({ id: newId(), menuItemId, recipe }));
  await tx.recipe.createMany({
    data: rows.map(({ id, menuItemId, recipe }) => ({
      id, restaurantId: targetId, menuItemId, name: recipe.name, variantName: recipe.variantName, modifierName: recipe.modifierName,
      yieldQuantity: recipe.yieldQuantity, wastagePercent: recipe.wastagePercent, packagingCost: recipe.packagingCost,
    })),
  });
  await tx.recipeLine.createMany({
    data: rows.flatMap(({ id, recipe }) => recipe.lines.map((line) => ({ recipeId: id, ingredientId: ingredients.get(line.ingredientId)!, quantity: line.quantity, unit: line.unit }))),
    skipDuplicates: true,
  });
  return rows.length;
}

/** Copies the address book entry of suppliers, never what is owed to them. */
export async function shareSuppliers(tx: Db, organizationId: string, sourceId: string, targetId: string) {
  const [sources, own] = await Promise.all([
    tx.supplier.findMany({ where: { restaurantId: sourceId, isActive: true } }),
    tx.supplier.findMany({ where: { restaurantId: targetId }, select: { id: true, name: true } }),
  ]);
  const missing = sources.filter((s) => !own.some((o) => same(o.name, s.name))).map((s) => ({ source: s, id: newId() }));
  await tx.supplier.createMany({
    data: missing.map(({ source, id }) => ({ ...source, id, restaurantId: targetId, openingBalance: 0, createdAt: undefined })),
  });
  await tx.sharedRecord.createMany({
    data: [...missing.map(({ source, id }) => ({ sourceId: source.id, targetId: id })), ...sources.flatMap((s) => own.filter((o) => same(o.name, s.name)).map((o) => ({ sourceId: s.id, targetId: o.id })))]
      .map((link) => ({ ...link, organizationId, kind: "SUPPLIER", restaurantId: targetId })),
    skipDuplicates: true,
  });
  return missing.length;
}
