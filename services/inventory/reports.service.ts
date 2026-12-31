import "server-only";
import { NotFoundError } from "@/lib/errors";
import { expiryStatus, suggestReorder } from "@/lib/inventory/rules";
import { formatQuantity, round } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { getZonedParts, safeTimeZone, startOfZonedDay } from "@/lib/timezone";
import { dishServings } from "./availability.service";
import { ingredientRows } from "./catalog.service";
import { seesCosts, type Actor, type Resource } from "./context";
import { supplierBalances } from "./purchasing.service";
import { recipeSummaries } from "./recipe.service";
import { getSettings } from "./stock.service";

const DAY = 86_400_000;

async function timeZoneOf(restaurantId: string) {
  const row = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  return row.timezone;
}

async function reorderRows(restaurantId: string, costs: boolean) {
  const settings = await getSettings(prisma, restaurantId);
  const days = settings.enabledAt ? Math.min(14, Math.max(1, Math.ceil((Date.now() - settings.enabledAt.getTime()) / DAY))) : 14;
  const [rows, used, pending, suppliers] = await Promise.all([
    ingredientRows(restaurantId, costs),
    prisma.stockMovement.groupBy({
      by: ["ingredientId"],
      where: { restaurantId, type: { in: ["CONSUMPTION", "PREPARATION"] }, quantity: { lt: 0 }, createdAt: { gte: new Date(Date.now() - days * DAY) } },
      _sum: { quantity: true },
    }),
    prisma.purchaseOrderItem.findMany({
      where: { purchaseOrder: { restaurantId, status: { in: ["AWAITING_APPROVAL", "APPROVED", "ORDERED", "PARTIALLY_RECEIVED"] } } },
    }),
    prisma.supplier.findMany({ where: { restaurantId }, select: { id: true, name: true, leadTimeDays: true } }),
  ]);
  return rows.filter((r) => r.isActive).flatMap((item) => {
    const dailyUsage = round(-Number(used.find((u) => u.ingredientId === item.id)?._sum.quantity ?? 0) / days);
    const supplier = suppliers.find((s) => s.id === item.supplierId);
    const incoming = pending
      .filter((p) => p.ingredientId === item.id)
      .reduce((s, p) => s + Math.max(0, Number(p.quantity) - Number(p.received)) * Number(p.unitFactor), 0);
    const suggestion = suggestReorder({ ...item, minimum: item.minimumStock, maximum: item.maximumStock, pending: round(incoming), dailyUsage, leadTimeDays: supplier?.leadTimeDays ?? 1 });
    return suggestion
      ? [{
          ingredientId: item.id, ingredient: item.name, baseUnit: item.baseUnit, available: item.available, dailyUsage,
          daysLeft: suggestion.daysLeft, quantity: suggestion.quantity, supplier: supplier?.name ?? null,
          cost: item.unitCost === null ? null : round(suggestion.quantity * item.unitCost, 2),
          reason: suggestion.estimated ? "Based on recent usage and lead time" : "Below minimum (not enough usage history)",
        }]
      : [];
  });
}

export async function inventoryOverview(actor: Actor) {
  const { restaurantId } = actor;
  const costs = seesCosts(actor);
  const timeZone = await timeZoneOf(restaurantId);
  const today = startOfZonedDay(new Date(), timeZone);
  const since = new Date(today.getTime() - 180 * DAY);
  const [rows, settings, days, mostUsed, wastage, purchases, servingsList, reorder, awaiting, suppliers] = await Promise.all([
    ingredientRows(restaurantId, costs),
    getSettings(prisma, restaurantId),
    prisma.$queryRaw<{ day: string; type: string; cost: number }[]>`
      SELECT to_char((s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${safeTimeZone(timeZone)}, 'YYYY-MM-DD') AS day, s.type::text AS type, SUM(s.cost)::float8 AS cost
      FROM "StockMovement" s WHERE s."restaurantId" = ${restaurantId} AND s."createdAt" >= ${since} AND s.type IN ('CONSUMPTION', 'PURCHASE') GROUP BY 1, 2`,
    prisma.stockMovement.groupBy({
      by: ["ingredientId"],
      where: { restaurantId, type: "CONSUMPTION", createdAt: { gte: new Date(today.getTime() - 6 * DAY) } },
      _sum: { cost: true },
    }),
    prisma.wastage.findMany({ where: { restaurantId, createdAt: { gte: since } }, include: { ingredient: true }, orderBy: { createdAt: "desc" } }),
    prisma.purchaseOrder.findMany({ where: { restaurantId }, include: { supplier: true }, orderBy: { orderDate: "desc" }, take: 6 }),
    dishServings(restaurantId),
    reorderRows(restaurantId, costs),
    prisma.purchaseOrder.count({ where: { restaurantId, status: "AWAITING_APPROVAL" } }),
    costs ? supplierBalances(restaurantId) : Promise.resolve([]),
  ]);
  const active = rows.filter((r) => r.isActive);
  const money = (value: number) => (costs ? round(value, 2) : null);
  const sum = <T>(list: T[], amount: (row: T) => number) => list.reduce((total, row) => total + amount(row), 0);
  const dayKey = (date: Date) => {
    const p = getZonedParts(date, timeZone);
    return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  };
  const consumption = days.filter((d) => d.type === "CONSUMPTION");
  const received = days.filter((d) => d.type === "PURCHASE");
  const byDay = (list: typeof days, key: string) => list.find((d) => d.day === key)?.cost ?? 0;
  const week = [...Array(7)].map((_, i) => dayKey(new Date(today.getTime() - (6 - i) * DAY + DAY / 2)));
  const months = [...new Set([...Array(180)].map((_, i) => dayKey(new Date(since.getTime() + (i + 1) * DAY)).slice(0, 7)))].slice(-6);
  const names = new Map(rows.map((r) => [r.id, r]));
  const expiring = active.filter((r) => r.expiry !== "FRESH");
  const low = active.filter((r) => r.status === "Low Stock");
  const out = active.filter((r) => r.status === "Out of Stock");
  const overdue = suppliers.filter((s) => s.overdue > 0);

  return {
    enabled: settings.enabled,
    costs,
    stats: {
      ingredients: active.length,
      value: money(sum(active, (r) => r.value ?? 0)),
      low: low.length,
      out: out.length,
      expiring: expiring.length,
      purchasesToday: money(byDay(received, dayKey(today))),
      consumptionToday: money(byDay(consumption, dayKey(today))),
      wastageToday: money(sum(wastage.filter((w) => w.createdAt >= today), (w) => Number(w.cost))),
    },
    alerts: [
      { label: `${low.length} ingredient(s) running low`, count: low.length, href: "/dashboard/inventory/ingredients?status=Low+Stock" },
      { label: `${out.length} ingredient(s) out of stock`, count: out.length, href: "/dashboard/inventory/ingredients?status=Out+of+Stock" },
      { label: `${expiring.length} ingredient(s) expiring or expired`, count: expiring.length, href: "/dashboard/inventory/expiry" },
      { label: `${awaiting} purchase order(s) awaiting approval`, count: awaiting, href: "/dashboard/inventory/purchases" },
      { label: `${overdue.length} supplier(s) with overdue payments`, count: overdue.length, href: "/dashboard/inventory/suppliers" },
    ].filter((a) => a.count > 0),
    charts: costs
      ? {
          consumption: week.map((d) => ({ label: d.slice(5), value: round(byDay(consumption, d), 2), other: round(byDay(received, d), 2) })),
          wastage: week.map((d) => ({ label: d.slice(5), value: round(sum(wastage.filter((w) => dayKey(w.createdAt) === d), (w) => Number(w.cost)), 2) })),
          monthly: months.map((month) => ({ label: month, value: round(sum(received.filter((m) => m.day.startsWith(month)), (m) => m.cost), 2) })),
          byCategory: [...new Set(active.map((r) => r.category))].map((category) => ({
            label: category, value: round(sum(active.filter((r) => r.category === category), (r) => r.value ?? 0), 2),
          })).sort((a, b) => b.value - a.value).slice(0, 8),
          mostUsed: mostUsed.map((m) => ({ label: names.get(m.ingredientId)?.name ?? "", value: round(Number(m._sum.cost), 2) }))
            .sort((a, b) => b.value - a.value).slice(0, 8),
        }
      : null,
    lowStock: [...out, ...low].slice(0, 8).map((r) => ({ id: r.id, label: r.name, detail: formatQuantity(r.available, r.baseUnit) })),
    expiringSoon: expiring.slice(0, 8).map((r) => ({ id: r.id, label: r.name, detail: r.nextExpiry?.toISOString().slice(0, 10) ?? "" })),
    recentPurchases: purchases.map((p) => ({ id: p.id, label: `${p.number} · ${p.supplier.name}`, detail: costs ? String(Number(p.total)) : p.status })),
    recentWastage: wastage.slice(0, 6).map((w) => ({ id: w.id, label: w.ingredient.name, detail: `${formatQuantity(Number(w.quantity), w.ingredient.baseUnit)} · ${w.reason}` })),
    payables: suppliers.filter((s) => s.outstanding !== 0).slice(0, 6).map((s) => ({ id: s.id, label: s.name, detail: String(s.outstanding) })),
    affectedDishes: servingsList.filter((d) => d.count <= 5).slice(0, 8).map((d) => ({
      id: `${d.menuItemId}:${d.variant}`, label: [d.name, d.variant].filter(Boolean).join(" · "), detail: `${d.count} left · ${d.limitedBy}`,
    })),
    reorder,
  };
}

export const overviewResource: Resource = { permission: "inventory.view", read: (actor) => inventoryOverview(actor) };

type Cell = string | number | null;
export interface Report {
  columns: string[];
  rows: Cell[][];
}

const date = (value: Date | null | undefined) => value?.toISOString().slice(0, 10) ?? "";

interface Range {
  from: Date;
  to: Date;
}

/** Each report is one entry: a title, whether it shows money, and how to build its table. */
const REPORTS: Record<string, { title: string; money?: boolean; dated?: boolean; build: (actor: Actor, range: Range) => Promise<Report> }> = {
  stock: {
    title: "Current Stock",
    build: async ({ restaurantId }) => ({
      columns: ["Ingredient", "Category", "Location", "On hand", "Reserved", "Available", "Status"],
      rows: (await ingredientRows(restaurantId, false)).map((r) => [
        r.name, r.category, r.location ?? "", formatQuantity(r.onHand, r.baseUnit), formatQuantity(r.reserved, r.baseUnit), formatQuantity(r.available, r.baseUnit), r.status,
      ]),
    }),
  },
  valuation: {
    title: "Inventory Valuation",
    money: true,
    build: async ({ restaurantId }) => ({
      columns: ["Ingredient", "Category", "On hand", "Unit", "Average unit cost", "Value"],
      rows: (await ingredientRows(restaurantId, true)).map((r) => [r.name, r.category, r.onHand, r.baseUnit, r.unitCost, r.value]),
    }),
  },
  low: {
    title: "Low Stock",
    build: async ({ restaurantId }) => ({
      columns: ["Ingredient", "Available", "Minimum", "Status"],
      rows: (await ingredientRows(restaurantId, false))
        .filter((r) => r.isActive && r.status !== "Available")
        .map((r) => [r.name, formatQuantity(r.available, r.baseUnit), formatQuantity(r.minimumStock, r.baseUnit), r.status]),
    }),
  },
  movements: {
    title: "Stock Movements",
    dated: true,
    build: async (actor, { from, to }) => ({
      columns: ["Date", "Ingredient", "Type", "Quantity", "Unit", "Balance", "Reason", "Employee"],
      rows: (await prisma.stockMovement.findMany({
        where: { restaurantId: actor.restaurantId, createdAt: { gte: from, lt: to } },
        include: { ingredient: true }, orderBy: { createdAt: "desc" }, take: 5000,
      })).map((m) => [m.createdAt.toISOString().slice(0, 16).replace("T", " "), m.ingredient.name, m.type, Number(m.quantity), m.ingredient.baseUnit, Number(m.balanceAfter), m.reason ?? "", m.userName ?? ""]),
    }),
  },
  consumption: {
    title: "Ingredient Consumption",
    dated: true,
    build: async (actor, { from, to }) => {
      const [used, rows] = await Promise.all([
        prisma.stockMovement.groupBy({
          by: ["ingredientId"],
          where: { restaurantId: actor.restaurantId, type: { in: ["CONSUMPTION", "PREPARATION"] }, quantity: { lt: 0 }, createdAt: { gte: from, lt: to } },
          _sum: { quantity: true, cost: true },
        }),
        ingredientRows(actor.restaurantId, false),
      ]);
      const names = new Map(rows.map((r) => [r.id, r]));
      return {
        columns: ["Ingredient", "Consumed", "Unit", ...(seesCosts(actor) ? ["Cost"] : []), "Turnover (times)"],
        rows: used.map((u) => {
          const item = names.get(u.ingredientId)!;
          const amount = -Number(u._sum.quantity);
          return [item.name, round(amount), item.baseUnit, ...(seesCosts(actor) ? [Number(u._sum.cost)] : []), item.onHand > 0 ? round(amount / item.onHand, 2) : null];
        }),
      };
    },
  },
  purchases: {
    title: "Purchase History",
    money: true,
    dated: true,
    build: async ({ restaurantId }, { from, to }) => ({
      columns: ["Date", "Number", "Supplier", "Invoice", "Status", "Total"],
      rows: (await prisma.purchaseOrder.findMany({ where: { restaurantId, orderDate: { gte: from, lt: to } }, include: { supplier: true }, orderBy: { orderDate: "desc" } }))
        .map((p) => [date(p.orderDate), p.number, p.supplier.name, p.invoiceNumber ?? "", p.status, Number(p.total)]),
    }),
  },
  prices: {
    title: "Ingredient Price History",
    money: true,
    dated: true,
    build: async ({ restaurantId }, { from, to }) => ({
      columns: ["Date", "Ingredient", "Supplier", "Price", "Per unit"],
      rows: (await prisma.purchaseOrderItem.findMany({
        where: { purchaseOrder: { restaurantId, orderDate: { gte: from, lt: to } } },
        include: { ingredient: true, purchaseOrder: { include: { supplier: true } } },
        orderBy: { purchaseOrder: { orderDate: "desc" } },
      })).map((i) => [date(i.purchaseOrder.orderDate), i.ingredient.name, i.purchaseOrder.supplier.name, Number(i.unitPrice), i.unit]),
    }),
  },
  payables: {
    title: "Outstanding Supplier Payments",
    money: true,
    build: async ({ restaurantId }) => ({
      columns: ["Supplier", "Purchases", "Paid", "Outstanding", "Overdue"],
      rows: (await supplierBalances(restaurantId)).map((s) => [s.name, s.totalPurchases, s.totalPaid, s.outstanding, s.overdue]),
    }),
  },
  expired: {
    title: "Expired and Expiring Stock",
    build: async ({ restaurantId }) => {
      const [batches, settings] = await Promise.all([
        prisma.ingredientBatch.findMany({ where: { restaurantId, remaining: { gt: 0 }, expiresAt: { not: null } }, include: { ingredient: true }, orderBy: { expiresAt: "asc" } }),
        getSettings(prisma, restaurantId),
      ]);
      return {
        columns: ["Ingredient", "Batch", "Remaining", "Expires", "Status"],
        rows: batches.map((b) => [b.ingredient.name, b.batchNumber ?? "", formatQuantity(Number(b.remaining), b.ingredient.baseUnit), date(b.expiresAt), expiryStatus(b.expiresAt, new Date(), settings.expiryWarningDays)])
          .filter((row) => row[4] !== "FRESH"),
      };
    },
  },
  wastage: {
    title: "Wastage",
    dated: true,
    build: async (actor, { from, to }) => ({
      columns: ["Date", "Ingredient", "Quantity", "Unit", "Reason", ...(seesCosts(actor) ? ["Cost"] : []), "Employee"],
      rows: (await prisma.wastage.findMany({ where: { restaurantId: actor.restaurantId, createdAt: { gte: from, lt: to } }, include: { ingredient: true }, orderBy: { createdAt: "desc" } }))
        .map((w) => [date(w.createdAt), w.ingredient.name, Number(w.quantity), w.ingredient.baseUnit, w.reason, ...(seesCosts(actor) ? [Number(w.cost)] : []), w.userName ?? ""]),
    }),
  },
  variance: {
    title: "Physical Stock Variance",
    dated: true,
    build: async (actor, { from, to }) => {
      const sessions = await prisma.stocktake.findMany({ where: { restaurantId: actor.restaurantId, status: "APPROVED", createdAt: { gte: from, lt: to } }, orderBy: { createdAt: "desc" } });
      return {
        columns: ["Date", "Ingredient", "System", "Counted", "Difference", "Unit", ...(seesCosts(actor) ? ["Value"] : []), "Approved by"],
        rows: sessions.flatMap((s) => (s.lines as unknown as { name: string; expected: number; counted: number | null; baseUnit: string; unitCost: number }[])
          .filter((l) => l.counted !== null)
          .map((l) => [date(s.createdAt), l.name, l.expected, l.counted, round(l.counted! - l.expected), l.baseUnit, ...(seesCosts(actor) ? [round((l.counted! - l.expected) * l.unitCost, 2)] : []), s.decidedBy ?? ""])),
      };
    },
  },
  recipes: {
    title: "Recipe Cost and Dish Gross Profit",
    money: true,
    build: async ({ restaurantId }) => ({
      columns: ["Recipe", "Option", "Cost", "Selling price", "Gross profit", "Margin %", "Food cost %"],
      rows: (await recipeSummaries(restaurantId)).recipes.filter((r) => r.price !== null && !r.isTemplate).map((r) => [
        r.name, [r.variantName, r.modifierName].filter(Boolean).join(" · "), r.cost, r.price, r.grossProfit, r.margin, r.foodCost,
      ]).sort((a, b) => Number(b[4]) - Number(a[4])),
    }),
  },
};

export const reportsResource: Resource = {
  permission: "inventory.reports",
  read: async (actor, query) => {
    const list = Object.entries(REPORTS)
      .filter(([, report]) => !report.money || seesCosts(actor))
      .map(([key, report]) => ({ key, title: report.title, dated: !!report.dated }));
    const key = query.get("type") ?? list[0].key;
    const report = REPORTS[key];
    if (!report || !list.some((r) => r.key === key)) throw new NotFoundError("Report not found.");
    const timeZone = await timeZoneOf(actor.restaurantId);
    const day = (value: string | null, offset: number) =>
      value && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? startOfZonedDay(new Date(`${value}T12:00:00Z`), timeZone, offset)
        : null;
    const range = {
      from: day(query.get("from"), 0) ?? new Date(Date.now() - 30 * DAY),
      to: day(query.get("to"), 1) ?? new Date(Date.now() + DAY),
    };
    return { list, type: key, title: report.title, ...(await report.build(actor, range)) };
  },
};
