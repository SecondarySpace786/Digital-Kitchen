import "server-only";
import { formatQuantity } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { dishServings } from "./availability.service";
import { ingredientRows } from "./catalog.service";
import { seesCosts, type Actor } from "./context";
import { inventoryOverview } from "./reports.service";
import { recipeSummaries } from "./recipe.service";
import { supplierBalances } from "./purchasing.service";

export interface InventoryAnswer {
  reply: string;
  details?: { title: string; subtitle?: string; badge?: string }[];
  action: { label: string; href: string };
}

const BASE = "/dashboard/inventory";
const DAY = 86_400_000;

/** The longest known name mentioned in the question, so "chicken breast" beats "chicken". */
function mentioned<T extends { name: string }>(question: string, rows: T[]) {
  return rows
    .filter((row) => question.includes(row.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length)[0];
}

/** Answers from recorded stock only; returns null when the question is about something else. */
export async function answerInventory(actor: Actor, raw: string): Promise<InventoryAnswer | null> {
  const q = raw.toLowerCase();
  const asks = (pattern: RegExp) => pattern.test(q);
  const rows = await ingredientRows(actor.restaurantId, seesCosts(actor));
  if (!rows.length) return null;

  const { currency } = await prisma.restaurant.findUniqueOrThrow({ where: { id: actor.restaurantId }, select: { currency: true } });
  const money = (value: number) => formatCurrency(value, currency);
  const restricted = { reply: "Your role cannot view ingredient costs.", action: { label: "Open inventory", href: BASE } };
  const item = mentioned(q, rows);

  if (asks(/how many .*(make|prepare)|kitn[ae].*(bana|ban sakt)/)) {
    const dishes = await dishServings(actor.restaurantId);
    const named = mentioned(q, dishes);
    const list = named ? dishes.filter((d) => d.name === named.name) : [...dishes].sort((a, b) => a.count - b.count).slice(0, 8);
    if (!list.length) return { reply: "No dish has a recipe yet, so I cannot estimate servings.", action: { label: "Add recipes", href: `${BASE}/recipes` } };
    return {
      reply: "Estimated servings from stock available now (dishes share ingredients):",
      details: list.map((d) => ({ title: [d.name, d.variant].filter(Boolean).join(" · "), subtitle: `Limited by ${d.limitedBy}`, badge: String(d.count) })),
      action: { label: "Open recipes", href: `${BASE}/recipes` },
    };
  }

  if (asks(/(cost|laagat|lagat).*(prepar|recipe|mak|of)|preparation cost|banane ki cost|gross profit/)) {
    if (!seesCosts(actor)) return restricted;
    const { recipes } = await recipeSummaries(actor.restaurantId);
    const priced = recipes.filter((r) => r.price !== null && !r.modifierName);
    const named = mentioned(q, priced);
    const list = named ? priced.filter((r) => r.name === named.name) : [...priced].sort((a, b) => (b.grossProfit ?? 0) - (a.grossProfit ?? 0)).slice(0, 5);
    if (!list.length) return { reply: "There are no dish recipes to cost yet.", action: { label: "Add recipes", href: `${BASE}/recipes` } };
    return {
      reply: named ? `Recipe cost for ${named.name}:` : "Dishes with the highest gross profit per serving (before overheads):",
      details: list.map((r) => ({ title: [r.name, r.variantName].filter(Boolean).join(" · "), subtitle: `Cost ${money(r.cost)} · price ${money(r.price!)}`, badge: `${money(r.grossProfit!)} profit` })),
      action: { label: "Open recipes", href: `${BASE}/recipes` },
    };
  }

  if (asks(/cheap|lowest.*price|sasta/) && item) {
    if (!seesCosts(actor)) return restricted;
    const suppliers = await supplierBalances(actor.restaurantId);
    const prices = await prisma.purchaseOrderItem.findMany({
      where: { ingredientId: item.id, received: { gt: 0 } },
      include: { purchaseOrder: true },
      orderBy: { purchaseOrder: { orderDate: "desc" } },
    });
    const latest = new Map<string, number>();
    for (const line of prices) {
      if (!latest.has(line.purchaseOrder.supplierId)) latest.set(line.purchaseOrder.supplierId, Number(line.unitPrice) / Number(line.unitFactor));
    }
    const per = item.baseUnit === "pc" ? 1 : 1000;
    return {
      reply: latest.size ? `Latest ${item.name} prices, cheapest first:` : `No received purchases of ${item.name} yet.`,
      details: [...latest].sort((a, b) => a[1] - b[1]).map(([id, price]) => ({ title: suppliers.find((s) => s.id === id)?.name ?? "Supplier", badge: money(price * per) })),
      action: { label: "Open suppliers", href: `${BASE}/suppliers` },
    };
  }

  if (asks(/running low|low stock|out of stock ingredient|khatam hone|kam (hai|ho)|کم/)) {
    const low = rows.filter((r) => r.isActive && r.status !== "Available");
    return {
      reply: low.length ? `${low.length} ingredient(s) are low or out of stock:` : "No ingredient is below its minimum.",
      details: low.slice(0, 10).map((r) => ({ title: r.name, subtitle: formatQuantity(r.available, r.baseUnit), badge: r.status })),
      action: { label: "Open ingredients", href: `${BASE}/ingredients` },
    };
  }

  if (asks(/expir|kharab hone/)) {
    const soon = rows.filter((r) => r.nextExpiry && r.nextExpiry.getTime() < Date.now() + 7 * DAY);
    return {
      reply: soon.length ? "Expiring within 7 days or already expired:" : "Nothing expires within 7 days.",
      details: soon.map((r) => ({ title: r.name, subtitle: r.nextExpiry!.toISOString().slice(0, 10) })),
      action: { label: "Open expiry", href: `${BASE}/expiry` },
    };
  }

  if (asks(/(purchase|order|khareed|mangwa).*(tomorrow|kal)|what.*should.*purchase|reorder/)) {
    const { reorder } = await inventoryOverview(actor);
    return {
      reply: reorder.length ? "Suggested purchases (estimates, nothing has been ordered):" : "Nothing needs ordering right now.",
      details: reorder.slice(0, 10).map((r) => ({ title: r.ingredient, subtitle: r.reason, badge: formatQuantity(r.quantity, r.baseUnit) })),
      action: { label: "Create a purchase order", href: `${BASE}/purchases?add=1` },
    };
  }

  const month = /this month|is month|is mahine/;
  if (asks(/waste|zaya|ضائع/) || asks(/purchase|khareed/) && asks(month) || asks(/stock.*use|used today|use hua|consum/)) {
    const wasted = asks(/waste|zaya|ضائع/);
    const purchased = !wasted && asks(/purchase|khareed/);
    const from = new Date();
    if (asks(month)) from.setUTCDate(1);
    from.setUTCHours(0, 0, 0, 0);
    if (!seesCosts(actor)) return restricted;
    const total = wasted
      ? await prisma.wastage.aggregate({ where: { restaurantId: actor.restaurantId, createdAt: { gte: from } }, _sum: { cost: true } })
      : await prisma.stockMovement.aggregate({ where: { restaurantId: actor.restaurantId, type: purchased ? "PURCHASE" : "CONSUMPTION", createdAt: { gte: from } }, _sum: { cost: true } });
    const what = wasted ? "Food wastage" : purchased ? "Stock purchased" : "Stock consumed";
    return {
      reply: `${what} since ${from.toISOString().slice(0, 10)}: ${money(Number(total._sum.cost ?? 0))}.`,
      action: { label: "Open reports", href: `${BASE}/reports` },
    };
  }

  if (item && asks(/how much|remaining|left|available|kitn|baqi|bacha|stock/)) {
    return {
      reply: `${item.name}: ${formatQuantity(item.available, item.baseUnit)} available (${formatQuantity(item.onHand, item.baseUnit)} on hand, ${formatQuantity(item.reserved, item.baseUnit)} reserved). Status: ${item.status}.`,
      action: { label: "Open ingredients", href: `${BASE}/ingredients` },
    };
  }
  return null;
}
