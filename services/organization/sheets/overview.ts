import "server-only";
import { grainFor, timeline } from "@/lib/analytics/buckets";
import { count, col, kpi, money, sheet, type Row, type Sheet } from "@/lib/analytics/sheet";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { addParts, contribution, MEASURES } from "@/lib/organization/measures";
import { FINISHED } from "@/lib/organization/transfers";
import { prisma } from "@/lib/prisma";
import { branchHealth, openAlerts } from "../health.service";
import { branchParts } from "../measures.service";
import { syncBooks } from "../figures.service";
import { dishSales, dishTotals, linkTo, owedToSuppliers, sellers, type OrgScope } from "./shared";

const OPEN_ORDERS = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY"] as const;
const SHOWN = 12;

export async function overviewSheet(scope: OrgScope): Promise<Sheet> {
  const { actor, branches, asked, window, now } = scope;
  const seesProfit = branches.length > 0 && branches.every((b) => actor.permissionsAt(b.id).includes("org.profit"));
  const shops = sellers(branches);
  const ids = branches.map((b) => b.id);
  if (seesProfit) await syncBooks(ids);
  const [current, before, dishes, people, pending, transfers, owed, health, alerts, activity] = await Promise.all([
    branchParts(branches, asked, "current", seesProfit), branchParts(branches, asked, "previous", seesProfit), dishSales(actor.organization.id, shops, asked),
    countPeople(ids), prisma.order.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: ids }, status: { in: [...OPEN_ORDERS] } }, _count: true }),
    prisma.stockTransfer.count({ where: { organizationId: actor.organization.id, status: { notIn: FINISHED }, OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] } }),
    seesProfit ? owedToSuppliers(ids) : null, branchHealth(branches, actor.organization.settings.health, now), openAlerts(actor, branches),
    prisma.organizationEvent.findMany({ where: { organizationId: actor.organization.id, branchId: { in: ids } }, orderBy: { createdAt: "desc" }, take: SHOWN }),
  ]);
  const total = addParts(current.rows.map((r) => r.parts)), old = addParts(before.rows.map((r) => r.parts));
  const nameOf = new Map(actor.branches.map((b) => [b.id, b.name]));
  const shopRows = current.rows.filter((r) => r.branch.kind !== "WAREHOUSE");
  const grain = grainFor(window.days);
  const line = timeline(current.sales.rows, window, grain, { net: (r) => r.net, orders: (r) => r.orders });
  const lineBefore = timeline(before.sales.rows, window.previous, grain, { net: (r) => r.net });
  const key = (name: keyof typeof MEASURES, more: Parameters<typeof kpi>[5] = {}) => {
    const m = MEASURES[name];
    return kpi(name, m.label, m.unit, m.of(total), m.help, { previous: m.of(old), lowerIsBetter: "lowerIsBetter" in m, ...more });
  };
  const ranking = (metric: string) => ({ href: linkTo(scope, "/comparison", { metric }) });
  const open = pending.reduce((s, p) => s + p._count, 0);
  const active = health.filter((h) => h.status === "ACTIVE").length;
  const silent = health.filter((h) => h.status === "ACTIVE" && (h.state === "UNKNOWN" || h.hubOnline === false));
  const low = health.reduce((s, h) => s + h.lowStock + h.outOfStock, 0);
  const bars = (id: string, title: string, unit: "MONEY" | "NUMBER", value: (p: (typeof shopRows)[number]["parts"]) => number, note?: string) => ({
    id, title, note, type: "bars" as const, unit, series: [{ key: "value", label: title }], drill: { list: "branch", param: "id" }, empty: "No figures in this period.",
    rows: shopRows.map((r) => ({ at: r.branch.id, label: r.branch.name, value: value(r.parts) })).sort((a, b) => b.value - a.value).slice(0, SHOWN),
  });
  const ranked = shopRows.map((r) => r.parts.net);
  const top = dishTotals(dishes);
  const behind = silent.length ? [{ tone: "warning" as const, text: `${silent.map((h) => h.name).join(", ")}: no recent contact. Sales made there without internet are not in these figures yet.` }] : [];
  return sheet({
    notices: [...behind, ...(window.running ? [{ tone: "info" as const, text: "This period is still running. Changes are measured up to the same moment of the period before." }] : [])],
    cards: [
      key("net", { spark: line.map((l) => l.net), ...ranking("net") }), key("orders", { spark: line.map((l) => l.orders), ...ranking("orders") }),
      ...(seesProfit ? [key("grossProfit", ranking("grossProfit")), key("netProfit", { href: linkTo(scope, "", { tab: "profit" }) }), key("expenses", ranking("expenses"))] : []),
      key("average", ranking("average")),
      kpi("branches", "Active branches", "NUMBER", active, "Branches and warehouses that are open.", { href: linkTo(scope, "/branches") }),
      kpi("offline", "Offline branches", "NUMBER", silent.length, "Open branches the cloud has not heard from. Their last known state is on the health page.", { lowerIsBetter: true, href: linkTo(scope, "/health") }),
      kpi("customers", "Total customers", "NUMBER", people.customers, people.linked ? "People known by name or contact. Somebody who proved the same phone or email in several branches counts once." : "Customers saved in each branch. Somebody known in two branches counts twice until customers are shared.", actor.can("org.customers") ? { href: linkTo(scope, "/customers") } : {}),
      kpi("staff", "Active staff", "NUMBER", people.staff, "Employees with an open account. Nobody is counted twice.", { caution: `${people.onShift} on shift now`, ...(actor.can("org.staff") ? { href: linkTo(scope, "/staff") } : {}) }),
      kpi("pending", "Pending orders", "NUMBER", open, "Orders that are waiting, in the kitchen or ready to serve, right now.", { lowerIsBetter: true }),
      kpi("low", "Low stock alerts", "NUMBER", low, "Ingredients that ran out or are below their limit, in all chosen branches.", { lowerIsBetter: true, ...(actor.can("org.stock") ? { href: linkTo(scope, "/warehouse") } : {}) }),
      kpi("transfers", "Pending stock transfers", "NUMBER", transfers, "Transfers that are asked for, on the way or not settled.", { href: linkTo(scope, "/transfers") }),
      ...(owed ? [kpi("owed", "Outstanding supplier payments", "MONEY", sumMoney([...owed.values()]), "Goods received and not paid yet. Money paid in advance to another supplier is not taken off.", { lowerIsBetter: true, href: linkTo(scope, "/warehouse/purchases") })] : []),
    ],
    charts: [
      { id: "trend", title: "Revenue trend", note: "All chosen branches, against the days before.", type: "lines", unit: "MONEY", series: [{ key: "net", label: "This period" }, { key: "before", label: "Period before" }], rows: line.map((l, i) => ({ at: String(l.at), net: l.net, before: lineBefore[i]?.net ?? null })) },
      bars("orders", "Orders by branch", "NUMBER", (p) => p.orders),
      ...(seesProfit ? [bars("profit", "Net profit by branch", "MONEY", (p) => p.netProfit), bars("expenses", "Expenses by branch", "MONEY", (p) => p.expenses)] : []),
    ],
    tables: [
      { id: "branches", title: "Branch performance", note: "Choose a branch to see only its figures.", drill: { list: "branch", param: "id" }, empty: "No branch matches these filters.",
        columns: [col("name", "Branch"), money("net", "Revenue"), col("share", "Share", "PERCENT"), count("orders", "Orders"), money("average", "Average order"), ...(seesProfit ? [money("netProfit", "Net profit")] : []), count("open", "Open orders"), col("rating", "Rating", "RATING"), col("state", "Connection")],
        rows: shopRows.map((r): Row => ({ id: r.branch.id, name: r.branch.name, net: r.parts.net, share: contribution(r.parts.net, ranked), orders: r.parts.orders, average: MEASURES.average.of(r.parts), ...(seesProfit ? { netProfit: r.parts.netProfit } : {}), open: pending.find((p) => p.restaurantId === r.branch.id)?._count ?? 0, rating: MEASURES.rating.of(r.parts), state: health.find((h) => h.id === r.branch.id)?.state ?? "" })).sort((a, b) => Number(b.net) - Number(a.net)),
        total: { net: total.net, orders: total.orders, average: MEASURES.average.of(total), ...(seesProfit ? { netProfit: total.netProfit } : {}), open, rating: MEASURES.rating.of(total) } },
      { id: "dishes", title: "Top performing dishes", note: "Before discounts. A dish shared from the main menu is one dish, whichever branch sold it.", empty: "No dish was sold in this period.",
        columns: [col("name", "Dish"), count("quantity", "Sold"), money("revenue", "Revenue"), count("branches", "Branches"), col("best", "Best branch")], rows: top.slice(0, SHOWN).map((d) => ({ id: d.id, name: d.name, quantity: d.quantity, revenue: d.revenue, branches: d.branches, best: nameOf.get(d.bestBranch) ?? "" })) },
      { id: "service", title: "Guests, delivery and staff", columns: [col("name", "Branch"), col("rating", "Rating", "RATING"), count("reviews", "Reviews"), count("complaints", "Complaints"), col("prep", "Kitchen", "MINUTES"), count("delivered", "Deliveries"), col("delivery", "Delivery", "MINUTES"), col("onTime", "On time", "PERCENT"), col("hours", "Hours worked", "HOURS"), money("perHour", "Revenue per hour")],
        rows: shopRows.map((r) => ({ id: r.branch.id, name: r.branch.name, ...service(r.parts) })), total: service(total) },
    ],
    extra: {
      alerts: alerts.slice(0, 8), health: health.map(({ id, name, code, state, why, lastContactAt }) => ({ id, name, code, state, why, lastContactAt })),
      activity: activity.map((a) => ({ id: a.id, action: a.action, branch: a.branchId ? nameOf.get(a.branchId) ?? "" : "", by: a.actorName, at: a.createdAt })),
    },
  });
}

const service = (p: Parameters<typeof MEASURES.rating.of>[0]) => ({
  rating: MEASURES.rating.of(p), reviews: p.reviews, complaints: p.complaints, prep: MEASURES.prepTime.of(p), delivered: p.delivered, delivery: MEASURES.deliveryTime.of(p), onTime: percent(p.onTime, p.promised),
  hours: roundMoney(p.workedMinutes / 60), perHour: p.workedMinutes ? roundMoney(p.net / (p.workedMinutes / 60)) : null,
});

/** People, not rows: somebody linked in three branches is one customer, and an employee assigned to two branches is one employee. */
export async function countPeople(ids: string[]) {
  const [[customers], staff, [shifts]] = await Promise.all([
    prisma.$queryRaw<{ n: number; linked: number }[]>`
      SELECT COUNT(DISTINCT COALESCE(l."organizationCustomerId", c.id))::int AS n, COUNT(l."customerId")::int AS linked
      FROM "Customer" c LEFT JOIN "OrganizationCustomerLink" l ON l."customerId" = c.id WHERE c."restaurantId" = ANY(${ids}::text[])`,
    prisma.user.count({ where: { restaurantId: { in: ids }, isActive: true, role: { not: "SUPER_ADMIN" } } }),
    prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(DISTINCT "userId")::int AS n FROM "StaffShift" WHERE "restaurantId" = ANY(${ids}::text[]) AND "clockOutAt" IS NULL`,
  ]);
  return { customers: customers.n, linked: customers.linked, staff, onShift: shifts.n };
}
