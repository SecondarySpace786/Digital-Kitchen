import "server-only";
import { Prisma } from "@prisma/client";
import { percent, roundMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { recipeSummaries } from "@/services/inventory/recipe.service";
import { IS_SOLD, SOLD_AT, salesEvents, type Range } from "./facts.service";

export type CostState = "ACTUAL" | "PARTLY" | "ESTIMATED" | "MISSING";

export interface DishProfit {
  id: string;
  kind: "DISH" | "COMBO" | "REMOVED";
  name: string;
  category: string;
  imageUrl: string | null;
  menuPrice: number | null;
  available: boolean;
  createdAt: Date | null;
  quantity: number;
  orders: number;
  gross: number;
  discount: number;
  refund: number;
  net: number;
  /** Ingredients really taken from stock, or today's recipe cost where stock was not tracked. Null when unknown. */
  ingredients: number | null;
  packaging: number;
  contribution: number | null;
  margin: number | null;
  /** Contribution of one portion. */
  perUnit: number | null;
  costPerUnit: number | null;
  cost: CostState;
}

/** Today's cost of one portion for each dish, from its recipe. Null when a recipe or a price is missing. */
export async function recipeCosts(restaurantId: string) {
  const { recipes, items } = await recipeSummaries(restaurantId);
  const dishes = new Map(items.map((item) => {
    const own = recipes.filter((r) => r.menuItemId === item.id && !r.modifierName && !r.isTemplate);
    // A dish sold only in sizes is costed at its first size.
    const recipe = own.find((r) => !r.variantName) ?? own[0];
    const complete = !!recipe?.lines.length && recipe.lines.every((l) => l.unitCost > 0);
    return [item.id, { ingredients: complete ? roundMoney(recipe.cost - recipe.packagingCost) : null, packaging: recipe?.packagingCost ?? 0, lines: recipe?.lines ?? [], wastagePercent: recipe?.wastagePercent ?? 0 }];
  }));
  return { dishes, items };
}
export type RecipeCosts = Awaited<ReturnType<typeof recipeCosts>>;

/**
 * Profit per dish. An order's discounts and refunds are shared over its dishes by their value.
 * A combo is one sale: its parts are never counted as separate sales.
 */
export async function dishProfits(restaurantId: string, range: Range): Promise<DishProfit[]> {
  const events = await salesEvents(restaurantId, range);
  const [rows, { dishes, items }, combos, categories] = await Promise.all([
    prisma.$queryRaw<{ id: string; kind: DishProfit["kind"]; name: string; quantity: number; orders: number; gross: number; discount: number; refund: number; cost: number; costed: number }[]>`
      WITH e AS (${events}),
      line AS (
        SELECT i.id, i."orderId", i.quantity, i."unitPrice" * i.quantity AS value, i."nameSnapshot" AS name, s.cost, s.id IS NOT NULL AND s.cost > 0 AS costed,
          COALESCE(i."comboDealId", i."menuItemId", 'removed:' || i."nameSnapshot") AS key, CASE WHEN i."comboDealId" IS NOT NULL THEN 'COMBO' WHEN i."menuItemId" IS NOT NULL THEN 'DISH' ELSE 'REMOVED' END AS kind,
          SUM(i."unitPrice" * i.quantity) OVER (PARTITION BY i."orderId") AS bill, COUNT(*) OVER (PARTITION BY i."orderId") AS lines
        FROM "OrderItem" i LEFT JOIN "OrderStock" s ON s."orderItemId" = i.id AND s.state = 'CONSUMED' WHERE i."orderId" IN (SELECT "orderId" FROM e)
      )
      SELECT l.key AS id, l.kind, MAX(l.name) AS name,
        COALESCE(SUM(l.quantity) FILTER (WHERE e.kind = 'SALE'), 0)::int AS quantity, COUNT(DISTINCT e."orderId") FILTER (WHERE e.kind = 'SALE')::int AS orders,
        COALESCE(SUM(l.value) FILTER (WHERE e.kind = 'SALE'), 0)::float8 AS gross,
        SUM(e.discount * CASE WHEN l.bill > 0 THEN l.value / l.bill ELSE 1.0 / l.lines END)::float8 AS discount, SUM(e.refund * CASE WHEN l.bill > 0 THEN l.value / l.bill ELSE 1.0 / l.lines END)::float8 AS refund,
        COALESCE(SUM(l.cost) FILTER (WHERE e.kind = 'SALE'), 0)::float8 AS cost, COALESCE(SUM(l.quantity) FILTER (WHERE e.kind = 'SALE' AND l.costed), 0)::int AS costed
      FROM e JOIN line l ON l."orderId" = e."orderId" GROUP BY 1, 2`,
    recipeCosts(restaurantId),
    prisma.comboDeal.findMany({ where: { restaurantId }, include: { items: true } }),
    prisma.menuCategory.findMany({ where: { restaurantId }, select: { id: true, name: true } }),
  ]);
  const sold = new Map(rows.map((r) => [r.id, r]));
  const categoryOf = new Map(categories.map((c) => [c.id, c.name]));

  const build = (base: Pick<DishProfit, "id" | "kind" | "name" | "category" | "imageUrl" | "menuPrice" | "available" | "createdAt">, unit: { ingredients: number | null; packaging: number }): DishProfit => {
    const r = sold.get(base.id);
    const quantity = r?.quantity ?? 0;
    const missing = quantity - (r?.costed ?? 0);
    const known = missing === 0 || unit.ingredients !== null;
    const ingredients = !known ? null : roundMoney((r?.cost ?? 0) + missing * (unit.ingredients ?? 0));
    const packaging = roundMoney(unit.packaging * quantity);
    const net = roundMoney((r?.gross ?? 0) - (r?.discount ?? 0) - (r?.refund ?? 0));
    const contribution = ingredients === null ? null : roundMoney(net - ingredients - packaging);
    const costPerUnit = quantity && ingredients !== null ? roundMoney((ingredients + packaging) / quantity) : unit.ingredients === null ? null : roundMoney(unit.ingredients + unit.packaging);
    return {
      ...base, quantity, orders: r?.orders ?? 0, gross: roundMoney(r?.gross ?? 0), discount: roundMoney(r?.discount ?? 0), refund: roundMoney(r?.refund ?? 0), net,
      ingredients, packaging, contribution, margin: contribution === null ? null : percent(contribution, net), costPerUnit,
      perUnit: contribution !== null && quantity ? roundMoney(contribution / quantity) : base.menuPrice !== null && costPerUnit !== null ? roundMoney(base.menuPrice - costPerUnit) : null,
      cost: !known || (!quantity && unit.ingredients === null) ? "MISSING" : !quantity || missing === quantity ? "ESTIMATED" : missing ? "PARTLY" : "ACTUAL",
    };
  };

  return [
    ...items.map((i) => build({ id: i.id, kind: "DISH", name: i.name, category: categoryOf.get(i.categoryId) ?? "", imageUrl: i.imageUrl, menuPrice: Number(i.basePrice), available: i.isAvailable, createdAt: i.createdAt }, dishes.get(i.id)!)),
    ...combos.map((c) => {
      const parts = c.items.map((p) => ({ quantity: p.quantity, ...dishes.get(p.menuItemId)! }));
      const complete = parts.length > 0 && parts.every((p) => p.ingredients !== null);
      return build({ id: c.id, kind: "COMBO", name: c.name, category: "Combos", imageUrl: c.imageUrl, menuPrice: Number(c.comboPrice), available: c.isActive, createdAt: c.createdAt },
        { ingredients: complete ? roundMoney(parts.reduce((s, p) => s + p.ingredients! * p.quantity, 0)) : null, packaging: parts.reduce((s, p) => s + (p.packaging ?? 0) * p.quantity, 0) });
    }),
    ...rows.filter((r) => !items.some((i) => i.id === r.id) && !combos.some((c) => c.id === r.id))
      .map((r) => build({ id: r.id, kind: "REMOVED", name: r.name, category: "No longer on the menu", imageUrl: null, menuPrice: null, available: false, createdAt: null }, { ingredients: null, packaging: 0 })),
  ];
}

/** Since when dishes are on the menu: the day they were added, or their first sale where older records were brought in. */
export async function onMenuSince(restaurantId: string, dishes: readonly { id: string; createdAt: Date | null }[]) {
  const sales = dishes.length ? await prisma.$queryRaw<{ id: string; at: Date }[]>`
    SELECT COALESCE(i."comboDealId", i."menuItemId") AS id, MIN(${SOLD_AT}) AS at FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
    WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND COALESCE(i."comboDealId", i."menuItemId") IN (${Prisma.join(dishes.map((d) => d.id))}) GROUP BY 1` : [];
  const first = new Map(sales.map((s) => [s.id, s.at]));
  return new Map(dishes.map((d) => { const sale = first.get(d.id); return [d.id, sale && (!d.createdAt || sale < d.createdAt) ? sale : d.createdAt]; }));
}

/** What each combo is worth apart and together, at today's menu and ingredient prices. */
export async function comboCards(restaurantId: string) {
  const [{ dishes, items }, combos] = await Promise.all([recipeCosts(restaurantId), prisma.comboDeal.findMany({ where: { restaurantId }, include: { items: true }, orderBy: { name: "asc" } })]);
  return combos.map((c) => {
    const parts = c.items.map((p) => {
      const item = items.find((i) => i.id === p.menuItemId);
      const cost = dishes.get(p.menuItemId);
      return { name: item?.name ?? "Removed dish", quantity: p.quantity, price: roundMoney(Number(item?.basePrice ?? 0) * p.quantity), cost: cost?.ingredients == null ? null : roundMoney((cost.ingredients + cost.packaging) * p.quantity) };
    });
    const separate = roundMoney(parts.reduce((s, p) => s + p.price, 0));
    const cost = parts.length && parts.every((p) => p.cost !== null) ? roundMoney(parts.reduce((s, p) => s + p.cost!, 0)) : null;
    const price = Number(c.comboPrice);
    const contribution = cost === null ? null : roundMoney(price - cost);
    return { id: c.id, name: c.name, active: c.isActive, price, separate, saving: roundMoney(separate - price), savingPercent: percent(separate - price, separate), cost, contribution, margin: contribution === null ? null : percent(contribution, price),
      separateContribution: cost === null ? null : roundMoney(separate - cost), parts };
  });
}

/** Portions of each dish sold per local day, with the dishes inside combos counted as portions to cook. */
export async function portionsByDay(restaurantId: string, range: Range, timeZone: string) {
  return prisma.$queryRaw<{ day: string; id: string; portions: number }[]>`
    SELECT to_char((${SOLD_AT} AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day, COALESCE(c."menuItemId", i."menuItemId") AS id, SUM(i.quantity * COALESCE(c.quantity, 1))::int AS portions
    FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id LEFT JOIN "ComboDealItem" c ON c."comboDealId" = i."comboDealId"
    WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${SOLD_AT} >= ${range.start} AND ${SOLD_AT} < ${range.end} AND COALESCE(c."menuItemId", i."menuItemId") IS NOT NULL
    GROUP BY 1, 2`;
}

export const inList = (ids: readonly string[]) => (ids.length ? Prisma.join([...ids]) : Prisma.sql`NULL`);
