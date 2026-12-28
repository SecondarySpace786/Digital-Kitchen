import "server-only";
import { requirementFor, servings } from "@/lib/inventory/rules";
import { round } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { loadRecipes } from "./order-stock.service";
import { getSettings, levelsOf } from "./stock.service";

export interface DishServings {
  menuItemId: string;
  name: string;
  variant: string;
  count: number;
  limitedBy: string;
}

/** Estimated servings per dish and size. Dishes sharing ingredients compete for them. */
export async function dishServings(restaurantId: string): Promise<DishServings[]> {
  const [recipes, ingredients, items] = await Promise.all([
    loadRecipes(prisma, restaurantId),
    prisma.ingredient.findMany({ where: { restaurantId }, include: { batches: { where: { remaining: { not: 0 } } } } }),
    prisma.menuItem.findMany({ where: { restaurantId }, select: { id: true, name: true } }),
  ]);
  const available = new Map(
    ingredients.map((i) => [i.id, round(levelsOf(i.batches).usable - Number(i.reserved))])
  );
  const names = new Map(ingredients.map((i) => [i.id, i.name]));

  return items.flatMap((item) => {
    const variants = new Set(recipes.filter((r) => r.menuItemId === item.id && !r.modifierName).map((r) => r.variantName));
    return [...variants].flatMap((variant) => {
      const need = requirementFor({ menuItemId: item.id, quantity: 1, variantName: variant, modifierNames: [] }, recipes, {});
      const result = servings(need, available);
      return result
        ? [{ menuItemId: item.id, name: item.name, variant, count: result.count, limitedBy: names.get(result.limitedBy) ?? "" }]
        : [];
    });
  });
}

/**
 * Marks dishes sold out, or back on sale, to match stock. Only dishes this
 * function switched off are ever switched back on.
 */
export async function refreshAvailability(restaurantId: string) {
  try {
    const settings = await getSettings(prisma, restaurantId);
    if (!settings.enabled || !settings.autoAvailability) return;
    const best = new Map<string, number>();
    for (const dish of await dishServings(restaurantId)) {
      best.set(dish.menuItemId, Math.max(best.get(dish.menuItemId) ?? 0, dish.count));
    }
    const ids = (test: (count: number) => boolean) => [...best].filter(([, count]) => test(count)).map(([id]) => id);
    await prisma.menuItem.updateMany({
      where: { restaurantId, id: { in: ids((c) => c === 0) }, isAvailable: true },
      data: { isAvailable: false, soldOutByStock: true },
    });
    await prisma.menuItem.updateMany({
      where: { restaurantId, id: { in: ids((c) => c > 0) }, soldOutByStock: true },
      data: { isAvailable: true, soldOutByStock: false },
    });
  } catch (error) {
    // The stock change is already saved; availability catches up on the next one.
    console.error("[inventory] availability refresh failed", error);
  }
}
