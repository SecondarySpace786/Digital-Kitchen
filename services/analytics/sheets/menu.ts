import "server-only";
import { growth } from "@/lib/analytics/growth";
import { engineerMenu, QUADRANTS, UNCLASSIFIED, type MenuRules } from "@/lib/analytics/menu-engineering";
import { col, count, kpi, money, share, sheet, type Row, type Sheet } from "@/lib/analytics/sheet";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { recipeSummaries } from "@/services/inventory/recipe.service";
import { daysIn, type Scope, type Sees } from "../context";
import { comboCards, dishProfits, onMenuSince, type DishProfit } from "../dishes.service";
import { readSettings } from "../settings.service";
import { localDay } from "@/lib/finance/period";

export const COST_STATES = { ACTUAL: "From stock used", PARTLY: "Partly estimated", ESTIMATED: "Estimated from the recipe", MISSING: "Cost not known" } as const;
const seesProfit = (sees: Sees) => sees.profit || sees.costs;

const both = ({ restaurantId, window }: Scope) => Promise.all([dishProfits(restaurantId, window), dishProfits(restaurantId, window.previous)]);
const sum = (rows: readonly DishProfit[], key: "gross" | "discount" | "refund" | "net") => sumMoney(rows.map((r) => r[key]));
const known = (rows: readonly DishProfit[]) => rows.filter((r) => r.contribution !== null);

export async function dishPerformance(scope: Scope, sees: Sees): Promise<Sheet> {
  const [now, before] = await both(scope);
  const old = new Map(before.map((d) => [d.id, d]));
  const sold = now.filter((d) => d.quantity || d.net).sort((a, b) => b.net - a.net);
  const open = seesProfit(sees);
  const covered = percent(sum(known(sold), "net"), sum(sold, "net"));
  const losing = sold.filter((d) => d.contribution !== null && d.contribution < 0);
  return sheet({
    notices: open && covered !== null && covered < 99 ? [{ tone: "warning", text: `The ingredient cost is known for dishes that make up ${Math.round(covered)}% of these sales. The others show no profit instead of a wrong one.` }] : [],
    cards: [
      kpi("portions", "Portions sold", "NUMBER", sold.reduce((s, d) => s + d.quantity, 0), "Dishes and combos on served orders. A combo counts once.", { previous: before.reduce((s, d) => s + d.quantity, 0) }),
      kpi("net", "Food sales", "MONEY", sum(sold, "net"), "After discounts and refunds, without service charge and delivery fees.", { previous: sum(before, "net") }),
      ...(open ? [kpi("contribution", "Earned after ingredients and packaging", "MONEY", known(sold).length ? sumMoney(known(sold).map((d) => d.contribution)) : null, "What the dishes with a known cost leave for wages, rent and profit.", { previous: known(before).length ? sumMoney(known(before).map((d) => d.contribution)) : null, caution: covered !== null && covered < 99 ? "Some costs are missing" : undefined }),
        kpi("losing", "Dishes sold at a loss", "NUMBER", losing.length, "Dishes that cost more than they brought in.", { lowerIsBetter: true })] : []),
      kpi("unsold", "On the menu but not sold", "NUMBER", now.filter((d) => d.available && !d.quantity).length, "Dishes and combos that are available and had no sale in this period.", { lowerIsBetter: true }),
    ],
    charts: [
      { id: "top", title: "Best sellers by food sales", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Food sales" }], rows: sold.slice(0, 10).map((d) => ({ at: d.id, label: d.name, value: d.net })), drill: { list: "dish", param: "id" } },
      ...(open ? [{ id: "earners", title: "Dishes that earn the most", type: "bars" as const, unit: "MONEY" as const, series: [{ key: "value", label: "Earned" }], rows: known(sold).filter((d) => d.contribution! > 0).sort((a, b) => b.contribution! - a.contribution!).slice(0, 10).map((d) => ({ at: d.id, label: d.name, value: d.contribution })), drill: { list: "dish", param: "id" }, empty: "No dish has a known cost yet. Add recipes and ingredient prices in Inventory." }] : []),
    ],
    tables: [{
      id: "dishes", title: "Every dish", drill: { list: "dish", param: "id" }, note: "Discounts and refunds of an order are shared over its dishes by their price.",
      columns: [col("name", "Dish"), col("category", "Category"), count("quantity", "Sold"), money("net", "Food sales"), share("change", "Change"), money("discount", "Discounts"), money("refund", "Refunds"), ...(open ? [money("ingredients", "Ingredients"), money("packaging", "Packaging"), money("contribution", "Earned"), share("margin", "Margin"), col("cost", "Cost")] : [])],
      rows: now.filter((d) => d.kind !== "REMOVED" || d.quantity || d.net).sort((a, b) => b.net - a.net).map((d): Row => ({ id: d.id, name: d.name, category: d.category, quantity: d.quantity, net: d.net, change: growth(d.net, old.get(d.id)?.net ?? 0).change, discount: d.discount, refund: d.refund, ...(open ? { ingredients: d.ingredients, packaging: d.packaging, contribution: d.contribution, margin: d.margin, cost: COST_STATES[d.cost] } : {}) })),
      total: { quantity: sold.reduce((s, d) => s + d.quantity, 0), net: sum(sold, "net"), discount: sum(sold, "discount"), refund: sum(sold, "refund") },
    }],
  });
}

export async function menuEngineering(scope: Scope, query: URLSearchParams): Promise<Sheet> {
  const saved = (await readSettings(scope.restaurantId)).menu;
  const rules: MenuRules = { ...saved, byCategory: query.has("byCategory") ? query.get("byCategory") === "1" : saved.byCategory };
  const list = (await dishProfits(scope.restaurantId, scope.window)).filter((d) => d.kind !== "REMOVED");
  const today = localDay(scope.now, scope.profile.timezone);
  const since = await onMenuSince(scope.restaurantId, list);
  const daysOnMenu = (id: string) => { const from = since.get(id); return from ? daysIn(localDay(from, scope.profile.timezone), today) - 1 : 0; };
  const { rows, thresholds } = engineerMenu(list.map((d) => ({
    id: d.id, name: d.name, group: d.category, quantity: d.quantity, price: d.quantity ? roundMoney(d.net / d.quantity) : d.menuPrice ?? 0, cost: d.costPerUnit, daysOnMenu: daysOnMenu(d.id), available: d.available, state: d.cost,
  })), rules);
  const keys = Object.keys(QUADRANTS) as (keyof typeof QUADRANTS)[];
  return sheet({
    notices: [{ tone: "info", text: `Popular means at least ${rules.popularity}% of an even share of the portions sold. Earning well means at least the average earned per portion. These groups are a starting point for your own decision: nothing on the menu changes by itself.` }],
    cards: keys.map((k) => kpi(k, `${QUADRANTS[k].label}s`, "NUMBER", rows.filter((r) => r.quadrant === k).length, `${QUADRANTS[k].meaning}. ${QUADRANTS[k].advice}`))
      .concat(kpi("none", "Not judged", "NUMBER", rows.filter((r) => !r.quadrant).length, "New dishes, dishes without a known cost, dishes not on sale, and groups with too few sales.")),
    tables: [
      { id: "matrix", title: "Menu engineering", drill: { list: "dish", param: "id" }, columns: [col("name", "Dish"), col("group", "Category"), col("label", "Group"), count("quantity", "Sold"), share("share", "Sales mix"), money("price", "Received per portion"), money("cost", "Cost per portion"), money("contribution", "Earned per portion"), money("totalContribution", "Earned in total"), share("margin", "Margin"), col("advice", "Idea")],
        rows: [...rows].sort((a, b) => b.quantity - a.quantity).map((r): Row => ({ id: r.id, name: r.name, group: r.group, label: r.quadrant ? QUADRANTS[r.quadrant].label : "Not judged", quantity: r.quantity, share: r.share, price: r.price, cost: r.cost, contribution: r.contribution, totalContribution: r.quantity ? r.totalContribution : null, margin: r.margin, advice: r.quadrant ? QUADRANTS[r.quadrant].advice : UNCLASSIFIED[r.reason!] })) },
      { id: "limits", title: "Dividing lines used", columns: [col("name", "Compared within"), count("dishes", "Dishes compared"), count("quantity", "Portions sold"), share("share", "Popular from"), money("contribution", "Earns well from")], rows: thresholds.filter((t) => t.dishes).map((t) => ({ id: t.group, name: t.group, dishes: t.dishes, quantity: t.quantity, share: t.share, contribution: t.contribution })) },
    ],
    extra: { rules, thresholds, points: rows.filter((r) => r.quadrant).map((r) => ({ id: r.id, name: r.name, group: r.group, quadrant: r.quadrant, share: r.share, contribution: r.contribution, quantity: r.quantity })) },
  });
}

export async function categoryPerformance(scope: Scope, sees: Sees): Promise<Sheet> {
  const [now, before] = await both(scope);
  const open = seesProfit(sees);
  const all = sum(now, "net");
  const groups = [...Map.groupBy(now, (d) => d.category || "Without a category")].map(([name, list]) => {
    const net = sum(list, "net"), costed = known(list);
    return {
      id: name, name, dishes: list.length, quantity: list.reduce((s, d) => s + d.quantity, 0), net, share: percent(net, all), change: growth(net, sum(before.filter((d) => (d.category || "Without a category") === name), "net")).change,
      ...(open ? { contribution: costed.some((d) => d.quantity) ? sumMoney(costed.map((d) => d.contribution)) : null, margin: percent(sumMoney(costed.map((d) => d.contribution)), sum(costed, "net")), covered: percent(sum(costed, "net"), net) } : {}),
    };
  }).filter((g) => g.net || g.quantity).sort((a, b) => b.net - a.net);
  return sheet({
    charts: [{ id: "categories", title: "Food sales by category", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Food sales" }], rows: groups.map((g) => ({ at: g.id, label: g.name, value: g.net })) }],
    tables: [{ id: "categories", title: "Categories", columns: [col("name", "Category"), count("dishes", "Dishes"), count("quantity", "Sold"), money("net", "Food sales"), share("share", "Share"), share("change", "Change"), ...(open ? [money("contribution", "Earned"), share("margin", "Margin"), share("covered", "Sales with a known cost")] : [])], rows: groups as Row[], total: { quantity: groups.reduce((s, g) => s + g.quantity, 0), net: all } }],
  });
}

export async function comboAnalysis(scope: Scope): Promise<Sheet> {
  const [cards, now] = await Promise.all([comboCards(scope.restaurantId), dishProfits(scope.restaurantId, scope.window)]);
  const sold = new Map(now.filter((d) => d.kind === "COMBO").map((d) => [d.id, d]));
  const combos = sum(now.filter((d) => d.kind === "COMBO"), "net");
  return sheet({
    notices: [{ tone: "info", text: "A combo is one sale. The dishes inside it are listed for cooking and cost only and are never counted as extra sales." }],
    cards: [
      kpi("sold", "Combos sold", "NUMBER", [...sold.values()].reduce((s, d) => s + d.quantity, 0), "Combos on served orders."), kpi("net", "Combo sales", "MONEY", combos, "After discounts and refunds."),
      kpi("share", "Share of food sales", "PERCENT", percent(combos, sum(now, "net")), "How much of the food sales came from combos."),
      kpi("losing", "Combos sold at a loss", "NUMBER", cards.filter((c) => c.contribution !== null && c.contribution < 0).length, "Combos priced below their ingredients and packaging.", { lowerIsBetter: true }),
    ],
    tables: [
      { id: "combos", title: "Combos at today's prices and costs", drill: { list: "dish", param: "id" }, empty: "There are no combos on the menu.", columns: [col("name", "Combo"), money("separate", "Bought separately"), money("price", "Combo price"), money("saving", "Guest saves"), share("savingPercent", "Saves"), money("cost", "Cost"), money("contribution", "Earned per combo"), share("margin", "Margin"), money("separateContribution", "Earned if bought separately"), count("quantity", "Sold"), money("net", "Sales")],
        rows: cards.map((c): Row => ({ id: c.id, name: c.name, separate: c.separate, price: c.price, saving: c.saving, savingPercent: c.savingPercent, cost: c.cost, contribution: c.contribution, margin: c.margin, separateContribution: c.separateContribution, quantity: sold.get(c.id)?.quantity ?? 0, net: sold.get(c.id)?.net ?? 0 })) },
      { id: "parts", title: "What is inside", empty: "There are no combos on the menu.", columns: [col("combo", "Combo"), col("name", "Dish"), count("quantity", "Portions"), money("price", "Price alone"), money("cost", "Cost")], rows: cards.flatMap((c) => c.parts.map((p, i): Row => ({ id: `${c.id}:${i}`, combo: c.name, name: p.name, quantity: p.quantity, price: p.price, cost: p.cost }))) },
    ],
  });
}

export async function recipeProfitability(scope: Scope): Promise<Sheet> {
  const [{ recipes, items }, now] = await Promise.all([recipeSummaries(scope.restaurantId), dishProfits(scope.restaurantId, scope.window)]);
  const sold = new Map(now.map((d) => [d.id, d.quantity]));
  const rows = recipes.filter((r) => r.menuItemId && !r.isTemplate).map((r): Row => {
    const complete = r.lines.length > 0 && r.lines.every((l) => l.unitCost > 0);
    return { id: r.id, dish: r.menuItemId, name: [r.name, r.variantName, r.modifierName].filter(Boolean).join(" · "), ingredients: r.lines.length, cost: complete ? r.cost : null, packaging: r.packagingCost, price: r.price, profit: complete ? r.grossProfit : null, margin: complete ? r.margin : null, food: complete ? r.foodCost : null, sold: sold.get(r.menuItemId!) ?? 0, state: complete ? "Complete" : r.lines.length ? "An ingredient has no price" : "No ingredients" };
  });
  const without = items.filter((i) => !recipes.some((r) => r.menuItemId === i.id && !r.isTemplate));
  const costed = rows.filter((r) => r.cost !== null);
  return sheet({
    notices: without.length ? [{ tone: "warning", text: `${without.length} dish${without.length === 1 ? " has" : "es have"} no recipe, so their cost is unknown.` }] : [],
    cards: [
      kpi("recipes", "Dishes with a recipe", "NUMBER", items.length - without.length, `Out of ${items.length} dishes on the menu.`),
      kpi("food", "Average food cost", "PERCENT", costed.length ? roundMoney(costed.reduce((s, r) => s + Number(r.food ?? 0), 0) / costed.length) : null, "Average over recipes with complete prices, at today's ingredient cost.", { lowerIsBetter: true }),
      kpi("losing", "Recipes priced below cost", "NUMBER", costed.filter((r) => Number(r.profit) < 0).length, "Dishes whose menu price does not cover ingredients and packaging.", { lowerIsBetter: true }),
    ],
    tables: [
      { id: "recipes", title: "Recipes at today's ingredient prices", empty: "No recipes yet. Add them in Inventory.", columns: [col("name", "Dish"), count("ingredients", "Ingredients"), money("cost", "Cost"), money("packaging", "Packaging inside cost"), money("price", "Menu price"), money("profit", "Left per portion"), share("margin", "Margin"), share("food", "Food cost"), count("sold", "Sold"), col("state", "Recipe")], rows: rows.sort((a, b) => Number(a.margin ?? 999) - Number(b.margin ?? 999)) },
      { id: "missing", title: "Dishes without a recipe", empty: "Every dish has a recipe.", columns: [col("name", "Dish"), money("price", "Menu price"), count("sold", "Sold")], rows: without.map((i) => ({ id: i.id, name: i.name, price: Number(i.basePrice), sold: sold.get(i.id) ?? 0 })) },
    ],
  });
}
