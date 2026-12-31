import "server-only";
import { can } from "@/lib/access";
import { NotFoundError } from "@/lib/errors";
import { roundMoney } from "@/lib/finance/money";
import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { recipeSummaries } from "@/services/inventory/recipe.service";
import { READERS, scopeOf, sees, type Resource } from "./context";
import { comboCards, dishProfits, onMenuSince } from "./dishes.service";

const monthStart = (month: string, back: number) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10); };

/** One dish: its figures, what one portion costs, and how both moved over the last six months. */
export const dishResource: Resource = {
  any: READERS,
  read: async (actor, query) => {
    const scope = await scopeOf(actor, query);
    const { restaurantId, window, profile, now } = scope;
    const own = query.get("id") ?? "";
    const see = sees(actor), costs = see.profit || see.costs;
    const month = localDay(now, profile.timezone).slice(0, 7);
    const months = Array.from({ length: 6 }, (_, i) => 5 - i).map((back) => ({ month: monthStart(month, back).slice(0, 7), start: startOfDay(monthStart(month, back), profile.timezone), end: startOfDay(monthStart(month, back - 1), profile.timezone) }));
    const [current, before, ...history] = await Promise.all([dishProfits(restaurantId, window), dishProfits(restaurantId, window.previous), ...months.map((m) => dishProfits(restaurantId, m))]);
    const dish = current.find((d) => d.id === own) ?? before.find((d) => d.id === own);
    if (!dish) throw new NotFoundError("This dish has no figures in this period.");
    const [{ recipes }, combos, reviews] = await Promise.all([
      costs ? recipeSummaries(restaurantId) : { recipes: [] }, costs && dish.kind === "COMBO" ? comboCards(restaurantId) : [], can(actor, "complaints.view") ? prisma.complaint.count({ where: { restaurantId, onHold: false, menuItemId: own, createdAt: { gte: window.start, lt: window.end } } }).catch(() => null) : null,
    ]);
    const since = dish.kind === "REMOVED" ? null : (await onMenuSince(restaurantId, [dish])).get(own);
    const old = before.find((d) => d.id === own);
    const strip = <T extends typeof dish>(d: T) => ({ quantity: d.quantity, net: d.net, discount: d.discount, refund: d.refund, average: d.quantity ? roundMoney(d.net / d.quantity) : null, ...(costs ? { ingredients: d.ingredients, packaging: d.packaging, contribution: d.contribution, margin: d.margin, costPerUnit: d.costPerUnit, perUnit: d.perUnit, cost: d.cost } : {}) });
    return {
      id: dish.id, name: dish.name, kind: dish.kind, category: dish.category, imageUrl: dish.imageUrl, menuPrice: dish.menuPrice, available: dish.available, currency: profile.currency, since: since ? localDay(since, profile.timezone) : null, period: { from: window.from, to: addDays(window.to, 0) },
      now: strip(dish), before: old ? strip(old) : null, complaints: reviews, costs,
      recipes: recipes.filter((r) => r.menuItemId === own && !r.isTemplate).map((r) => ({ id: r.id, name: r.variantName ?? r.modifierName ?? "Standard", cost: r.cost, packaging: r.packagingCost, wastagePercent: r.wastagePercent, price: r.price, lines: r.lines.map((l) => ({ name: l.ingredient, quantity: l.quantity, unit: l.baseUnit, unitCost: l.unitCost, cost: roundMoney(l.quantity * l.unitCost) })) })),
      combo: combos.find((c) => c.id === own) ?? null,
      history: history.map((list, i) => { const d = list.find((x) => x.id === own); return { month: months[i].month, quantity: d?.quantity ?? 0, net: d?.net ?? 0, ...(costs ? { contribution: d?.quantity ? d.contribution : null, costPerUnit: d?.quantity ? d.costPerUnit : null } : {}) }; }),
    };
  },
};
