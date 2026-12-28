import "server-only";
import type { OrderStock, Prisma } from "@prisma/client";
import { ConflictError } from "@/lib/errors";
import { nextStep, requirementFor, targetState, type Combos, type RecipeRule } from "@/lib/inventory/rules";
import { formatQuantity, round } from "@/lib/inventory/units";
import { consumeStock, getSettings, levelsOf, lockIngredients, logMovement, type Db } from "./stock.service";

type Line = { ingredientId: string; quantity: number };

export async function loadRecipes(db: Db, restaurantId: string, menuItemIds?: string[]): Promise<RecipeRule[]> {
  const recipes = await db.recipe.findMany({
    where: { restaurantId, isTemplate: false, menuItemId: menuItemIds ? { in: menuItemIds } : { not: null } },
    include: { lines: true },
  });
  return recipes.map((recipe) => ({
    menuItemId: recipe.menuItemId,
    variantName: recipe.variantName,
    modifierName: recipe.modifierName,
    wastagePercent: Number(recipe.wastagePercent),
    lines: recipe.lines.map((l) => ({ ingredientId: l.ingredientId, quantity: Number(l.quantity) })),
  }));
}

const nameOf = (value: Prisma.JsonValue) =>
  value && typeof value === "object" && !Array.isArray(value) && typeof value.name === "string" ? value.name : null;

/**
 * Brings reservations and consumption in line with an order's current state.
 * Safe to call any number of times: each order line holds one record, and a
 * consumed line is never touched again. Call inside the order's transaction.
 */
export async function syncOrderStock(tx: Db, orderId: string) {
  // Also serialises two requests working on the same order.
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) return;
  const settings = await getSettings(tx, order.restaurantId);
  // Orders that existed before inventory was switched on are never deducted.
  if (!settings.enabled || !settings.enabledAt || order.createdAt < settings.enabledAt) return;

  const records = new Map(
    (await tx.orderStock.findMany({ where: { orderId } })).map((r) => [r.orderItemId, r])
  );
  const pending = order.items.flatMap((item) => {
    const record = records.get(item.id);
    const step = nextStep(record?.state, targetState(order.status, item.status, settings.deductOnApproval));
    return step ? [{ item, record, step }] : [];
  });
  if (!pending.length) return;

  const combos: Combos = {};
  const comboParts = await tx.comboDealItem.findMany({
    where: { comboDealId: { in: pending.flatMap((p) => p.item.comboDealId ?? []) } },
  });
  for (const part of comboParts) (combos[part.comboDealId] ??= []).push(part);
  const recipes = await loadRecipes(tx, order.restaurantId, [
    ...pending.flatMap((p) => p.item.menuItemId ?? []),
    ...comboParts.map((p) => p.menuItemId),
  ]);

  const linesFor = ({ item, record }: (typeof pending)[number]): Line[] => {
    // A reservation is consumed as reserved, even if the recipe changed since.
    if (record && record.state !== "RELEASED") return record.lines as unknown as Line[];
    const modifiers = Array.isArray(item.selectedModifiers) ? item.selectedModifiers : [];
    const need = requirementFor(
      {
        menuItemId: item.menuItemId,
        comboDealId: item.comboDealId,
        quantity: item.quantity,
        variantName: nameOf(item.selectedVariant),
        modifierNames: modifiers.flatMap((m) => nameOf(m) ?? []),
      },
      recipes,
      combos
    );
    return [...need].map(([ingredientId, quantity]) => ({ ingredientId, quantity }));
  };

  const work = pending.map((entry) => ({ ...entry, lines: linesFor(entry) })).filter((e) => e.lines.length);
  const ingredients = await lockIngredients(tx, order.restaurantId, work.flatMap((w) => w.lines.map((l) => l.ingredientId)));
  // Food that already exists is recorded even when the books say there was not enough.
  const finished = order.status === "READY" || order.status === "SERVED" || order.status === "COMPLETED";
  const strict = !settings.allowNegative && !finished;

  const setReserved = async (ingredientId: string, change: number) => {
    const ingredient = ingredients.get(ingredientId)!;
    const next = Math.max(0, round(Number(ingredient.reserved) + change));
    await tx.ingredient.update({ where: { id: ingredientId }, data: { reserved: next } });
    ingredient.reserved = next as unknown as typeof ingredient.reserved;
  };

  const logHold = async (type: "RESERVATION" | "RELEASE", line: Line) => {
    const ingredient = ingredients.get(line.ingredientId)!;
    const batches = await tx.ingredientBatch.findMany({ where: { ingredientId: line.ingredientId, remaining: { not: 0 } } });
    await logMovement(tx, ingredient, {
      type,
      quantity: type === "RESERVATION" ? line.quantity : -line.quantity,
      balanceAfter: levelsOf(batches).onHand,
      unitCost: Number(ingredient.averageCost),
      orderId,
      reason: order.orderNumber,
    });
  };

  const save = async (entry: (typeof work)[number], state: OrderStock["state"], cost: number) => {
    const data = { state, cost, lines: entry.lines };
    await tx.orderStock.upsert({
      where: { orderItemId: entry.item.id },
      create: { ...data, restaurantId: order.restaurantId, orderId, orderItemId: entry.item.id },
      update: data,
    });
  };

  // Releases first, so a cancellation frees stock for the lines that follow.
  work.sort((a, b) => Number(b.step === "release") - Number(a.step === "release"));
  for (const entry of work) {
    const held = entry.record?.state === "RESERVED";
    if (entry.step === "reserve") {
      for (const line of entry.lines) {
        const ingredient = ingredients.get(line.ingredientId)!;
        if (strict) {
          const batches = await tx.ingredientBatch.findMany({ where: { ingredientId: line.ingredientId, remaining: { not: 0 } } });
          const free = round(levelsOf(batches).usable - Number(ingredient.reserved));
          if (line.quantity > free) {
            throw new ConflictError(
              `Not enough ${ingredient.name}: ${formatQuantity(line.quantity, ingredient.baseUnit)} needed, ${formatQuantity(Math.max(0, free), ingredient.baseUnit)} available.`
            );
          }
        }
        await setReserved(line.ingredientId, line.quantity);
        await logHold("RESERVATION", line);
      }
      await save(entry, "RESERVED", 0);
      continue;
    }

    if (held) for (const line of entry.lines) await setReserved(line.ingredientId, -line.quantity);
    if (entry.step === "release") {
      for (const line of entry.lines) await logHold("RELEASE", line);
      await save(entry, "RELEASED", 0);
      continue;
    }

    let cost = 0;
    for (const line of entry.lines) {
      cost += await consumeStock(tx, ingredients.get(line.ingredientId)!, {
        type: "CONSUMPTION",
        quantity: line.quantity,
        strict,
        orderId,
        reason: order.orderNumber,
      });
    }
    await save(entry, "CONSUMED", round(cost, 2));
  }
}
