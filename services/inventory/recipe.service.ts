import "server-only";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { profit, recipeCost } from "@/lib/inventory/costing";
import { createsCycle } from "@/lib/inventory/rules";
import { UNITS, round, toBase, type PackSize } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { dishServings, refreshAvailability } from "./availability.service";
import { ingredientRows } from "./catalog.service";
import {
  action, id, money, optionalDate, optionalId, optionalText, positive, quantity, seesCosts, text,
  type Actor, type Resource,
} from "./context";
import { consumeStock, getSettings, inTransaction, lockIngredients, receiveStock } from "./stock.service";

export async function recipeSummaries(restaurantId: string) {
  const [recipes, items] = await Promise.all([
    prisma.recipe.findMany({
      where: { restaurantId },
      include: { lines: { include: { ingredient: true } }, output: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.menuItem.findMany({
      where: { restaurantId },
      include: { variants: { orderBy: { sortOrder: "asc" } }, modifiers: { orderBy: { sortOrder: "asc" } } },
      orderBy: { name: "asc" },
    }),
  ]);
  const byId = new Map(items.map((i) => [i.id, i]));
  return {
    items,
    recipes: recipes.map((recipe) => {
      const item = recipe.menuItemId ? byId.get(recipe.menuItemId) : null;
      const lines = recipe.lines.map((l) => ({
        ingredientId: l.ingredientId,
        ingredient: l.ingredient.name,
        baseUnit: l.ingredient.baseUnit,
        quantity: Number(l.quantity),
        unit: l.unit,
        unitCost: Number(l.ingredient.averageCost),
      }));
      const cost = recipeCost(lines, { wastagePercent: Number(recipe.wastagePercent), packagingCost: Number(recipe.packagingCost) });
      const variant = item?.variants.find((v) => v.name === recipe.variantName);
      const modifier = item?.modifiers.find((m) => m.name === recipe.modifierName);
      const price = modifier
        ? Number(modifier.priceDelta)
        : item
          ? Number(item.basePrice) + Number(variant?.priceDelta ?? 0)
          : null;
      return {
        id: recipe.id,
        name: recipe.name,
        menuItemId: recipe.menuItemId,
        variantName: recipe.variantName,
        modifierName: recipe.modifierName,
        outputIngredientId: recipe.outputIngredientId,
        output: recipe.output?.name ?? null,
        yieldQuantity: Number(recipe.yieldQuantity),
        wastagePercent: Number(recipe.wastagePercent),
        packagingCost: Number(recipe.packagingCost),
        isTemplate: recipe.isTemplate,
        lines,
        cost,
        price,
        ...(price === null ? { grossProfit: null, margin: null, foodCost: null } : profit(price, cost)),
      };
    }),
  };
}

const lineSchema = z.object({ ingredientId: id, quantity: positive, unit: z.enum(UNITS as [string, ...string[]]) });

const recipeSchema = z.object({
  id: optionalId,
  kind: z.enum(["DISH", "PREPARATION", "TEMPLATE"]),
  name: optionalText,
  menuItemId: optionalId,
  variantName: text.default(""),
  modifierName: text.default(""),
  outputIngredientId: optionalId,
  yieldQuantity: quantity.default(0),
  wastagePercent: z.coerce.number().min(0).max(500).default(0),
  packagingCost: money.default(0),
  lines: z.array(lineSchema).min(1, "Add at least one ingredient.").max(60),
});

async function saveRecipe(actor: Actor, input: z.infer<typeof recipeSchema>) {
  const { restaurantId } = actor;
  const ids = input.lines.map((l) => l.ingredientId);
  if (new Set(ids).size !== ids.length) throw new ConflictError("Each ingredient can be listed once.");
  const ingredients = new Map(
    (await prisma.ingredient.findMany({ where: { restaurantId, id: { in: ids } } })).map((i) => [i.id, i])
  );
  const lines = input.lines.map((line) => {
    const item = ingredients.get(line.ingredientId);
    if (!item) throw new NotFoundError("Ingredient not found.");
    const amount = toBase(line.quantity, line.unit, item.baseUnit, item.packSizes as unknown as PackSize[]);
    return { ingredientId: item.id, quantity: amount, unit: line.unit };
  });

  let name = input.name;
  const dish = input.kind === "DISH";
  if (dish) {
    const item = await prisma.menuItem.findFirst({ where: { id: input.menuItemId ?? "", restaurantId } });
    if (!item) throw new NotFoundError("Choose a dish.");
    name = item.name;
  }
  if (input.kind === "PREPARATION") {
    const output = await prisma.ingredient.findFirst({ where: { id: input.outputIngredientId ?? "", restaurantId } });
    if (!output || !input.yieldQuantity) throw new ConflictError("Choose the prepared item and how much one batch makes.");
    const others = await prisma.recipe.findMany({
      where: { restaurantId, outputIngredientId: { not: null }, id: { not: input.id ?? undefined } },
      include: { lines: true },
    });
    const graph = new Map(others.map((r) => [r.outputIngredientId!, r.lines.map((l) => l.ingredientId)]));
    if (createsCycle(output.id, ids, graph)) throw new ConflictError("A preparation cannot be made from itself.");
    name ??= output.name;
  }
  if (!name) throw new ConflictError("Name the recipe.");

  const data = {
    name,
    menuItemId: dish ? input.menuItemId : null,
    variantName: dish ? input.variantName : "",
    modifierName: dish ? input.modifierName : "",
    outputIngredientId: input.kind === "PREPARATION" ? input.outputIngredientId : null,
    yieldQuantity: input.yieldQuantity,
    wastagePercent: input.wastagePercent,
    packagingCost: input.packagingCost,
    isTemplate: input.kind === "TEMPLATE",
  };
  if (dish) {
    const clash = await prisma.recipe.findFirst({
      where: { restaurantId, menuItemId: data.menuItemId, variantName: data.variantName, modifierName: data.modifierName, id: { not: input.id ?? undefined } },
    });
    if (clash) throw new ConflictError("That dish and option already has a recipe.");
  }

  await inTransaction(async (tx) => {
    if (input.id) {
      const changed = await tx.recipe.updateMany({ where: { id: input.id, restaurantId }, data });
      if (!changed.count) throw new NotFoundError("Recipe not found.");
      await tx.recipeLine.deleteMany({ where: { recipeId: input.id } });
      await tx.recipeLine.createMany({ data: lines.map((l) => ({ ...l, recipeId: input.id! })) });
    } else {
      await tx.recipe.create({ data: { ...data, restaurantId, lines: { create: lines } } });
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: actor.userId, action: `Saved recipe ${name}`, entityType: "Inventory" });
  });
  await refreshAvailability(restaurantId);
}

const produceSchema = z.object({ id, batches: positive, actualYield: quantity.default(0), expiresAt: optionalDate });

async function produce(actor: Actor, input: z.infer<typeof produceSchema>) {
  const { restaurantId } = actor;
  const recipe = await prisma.recipe.findFirst({ where: { id: input.id, restaurantId }, include: { lines: true } });
  if (!recipe?.outputIngredientId) throw new NotFoundError("Preparation recipe not found.");
  const output = recipe.outputIngredientId;
  await inTransaction(async (tx) => {
    const settings = await getSettings(tx, restaurantId);
    const locked = await lockIngredients(tx, restaurantId, [output, ...recipe.lines.map((l) => l.ingredientId)]);
    let cost = 0;
    for (const line of recipe.lines) {
      cost += await consumeStock(tx, locked.get(line.ingredientId)!, {
        type: "PREPARATION", quantity: round(Number(line.quantity) * input.batches), strict: !settings.allowNegative,
        reason: `Used in ${recipe.name}`, userName: actor.name,
      });
    }
    const made = input.actualYield || round(Number(recipe.yieldQuantity) * input.batches);
    await receiveStock(tx, locked.get(output)!, {
      type: "PREPARATION", quantity: made, unitCost: round(cost / made, 6), expiresAt: input.expiresAt,
      reason: `Prepared ${recipe.name}`, userName: actor.name,
    });
  });
  await refreshAvailability(restaurantId);
}

export const recipesResource: Resource = {
  permission: "inventory.view",
  read: async (actor) => {
    const { restaurantId } = actor;
    const [summary, ingredients, servingsList, settings] = await Promise.all([
      recipeSummaries(restaurantId),
      ingredientRows(restaurantId, seesCosts(actor)),
      dishServings(restaurantId),
      getSettings(prisma, restaurantId),
    ]);
    const hide = !seesCosts(actor);
    return {
      recipes: summary.recipes.map((r) =>
        hide
          ? { ...r, cost: null, price: null, grossProfit: null, margin: null, foodCost: null, packagingCost: 0, lines: r.lines.map((l) => ({ ...l, unitCost: 0 })) }
          : r
      ),
      dishes: summary.items.map((i) => ({
        id: i.id, name: i.name, price: Number(i.basePrice), isAvailable: i.isAvailable,
        variants: i.variants.map((v) => v.name), modifiers: i.modifiers.map((m) => m.name),
      })),
      ingredients: ingredients.filter((i) => i.isActive),
      servings: servingsList,
      enabled: settings.enabled,
    };
  },
  actions: {
    save: action("inventory.recipes", recipeSchema, saveRecipe),
    remove: action("inventory.recipes", z.object({ id }), async ({ restaurantId }, input) => {
      await prisma.recipe.deleteMany({ where: { id: input.id, restaurantId } });
    }),
    produce: action("inventory.stock", produceSchema, produce),
  },
};
