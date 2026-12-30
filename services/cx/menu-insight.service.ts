import "server-only";
import { prisma } from "@/lib/prisma";

const KEEP_MS = 10 * 60_000;
const DAYS = 60;

interface MenuInsight {
  /** Times each dish was sold recently. */
  sold: Map<string, number>;
  /** Dishes sold in the same order, most frequent first. */
  together: Map<string, string[]>;
  ingredients: Map<string, string[]>;
}

const saved = new Map<string, { until: number; insight: Promise<MenuInsight> }>();

async function load(restaurantId: string): Promise<MenuInsight> {
  const since = new Date(Date.now() - DAYS * 86_400_000);
  const [sold, pairs, recipes] = await Promise.all([
    prisma.orderItem.groupBy({
      by: ["menuItemId"], _sum: { quantity: true },
      where: { menuItemId: { not: null }, order: { restaurantId, createdAt: { gte: since }, status: { not: "CANCELLED" } } },
    }),
    prisma.$queryRaw<{ dish: string; other: string }[]>`
      SELECT a."menuItemId" AS dish, b."menuItemId" AS other
      FROM "Order" o
      JOIN "OrderItem" a ON a."orderId" = o."id"
      JOIN "OrderItem" b ON b."orderId" = o."id" AND b."menuItemId" <> a."menuItemId"
      WHERE o."restaurantId" = ${restaurantId} AND o."createdAt" >= ${since} AND o."status" <> 'CANCELLED'
      GROUP BY 1, 2 HAVING COUNT(DISTINCT o."id") >= 2
      ORDER BY 1, COUNT(DISTINCT o."id") DESC, 2
      LIMIT 2000`,
    prisma.recipe.findMany({
      where: { restaurantId, isTemplate: false, menuItemId: { not: null }, variantName: "", modifierName: "" },
      select: { menuItemId: true, lines: { select: { ingredient: { select: { name: true, category: { select: { name: true } } } } } } },
    }),
  ]);
  const together = new Map<string, string[]>();
  for (const { dish, other } of pairs) {
    const list = together.get(dish) ?? [];
    if (list.length < 4) together.set(dish, [...list, other]);
  }
  return {
    sold: new Map(sold.map((row) => [row.menuItemId!, row._sum.quantity ?? 0])),
    together,
    ingredients: new Map(recipes.map((recipe) => [
      recipe.menuItemId!,
      recipe.lines.filter((l) => !/packag|clean|dispos/i.test(l.ingredient.category?.name ?? "")).map((l) => l.ingredient.name),
    ])),
  };
}

/** What sales and recipes say about the menu. Kept briefly, because every guest screen asks for it. */
export function menuInsight(restaurantId: string): Promise<MenuInsight> {
  const kept = saved.get(restaurantId);
  if (kept && kept.until > Date.now()) return kept.insight;
  const insight = load(restaurantId);
  saved.set(restaurantId, { until: Date.now() + KEEP_MS, insight });
  insight.catch(() => saved.delete(restaurantId));
  return insight;
}
