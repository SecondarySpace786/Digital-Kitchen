import "server-only";
import { Prisma } from "@prisma/client";
import { GRAINS, grainFor, timeline, type Grain } from "@/lib/analytics/buckets";
import { growth } from "@/lib/analytics/growth";
import { col, count, kpi, money, share, sheet, type Notice, type Row, type Sheet } from "@/lib/analytics/sheet";
import { judgeTarget, TARGET_METRICS, TARGET_STATES, type TargetMetricKey } from "@/lib/analytics/targets";
import { isOpenComplaint } from "@/lib/cx/complaints";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { addDays, localDay } from "@/lib/finance/period";
import { addParts, contribution, MEASURE_KEYS, measure, rank, type MeasureKey, type Parts } from "@/lib/organization/measures";
import { prisma } from "@/lib/prisma";
import { IS_SOLD, SOLD_AT } from "@/services/analytics/facts.service";
import { dailyProfit } from "@/services/analytics/books.service";
import { analyticsReady } from "@/services/analytics/ready";
import { cxReady } from "@/services/cx/ready";
import { loyaltyReady } from "@/services/loyalty/ready";
import { readProgram } from "@/services/loyalty/ledger.service";
import { valueOfPoint } from "@/services/loyalty/overview.service";
import { clocksOf, inTurns, profitFigures, syncBooks, type Asked } from "../figures.service";
import { branchParts } from "../measures.service";
import { dishSales, dishTotals, linkTo, sellers, yearBefore, type OrgScope } from "./shared";

/** More lines than this in one chart cannot be told apart. */
const LINES = 3;
const LISTED = 15;
const notReady = (what: string) => sheet({ notices: [{ tone: "warning", text: `${what} needs a database update first.` }] });

const seesProfit = (scope: OrgScope) => scope.branches.length > 0 && scope.branches.every((b) => scope.actor.permissionsAt(b.id).includes("org.profit"));
const grainOf = (scope: OrgScope): Grain => { const asked = scope.query.get("grain") as Grain; return Object.hasOwn(GRAINS, asked) ? asked : grainFor(scope.window.days); };

export async function rankingSheet(scope: OrgScope): Promise<Sheet> {
  const branches = sellers(scope.branches);
  const profit = seesProfit(scope);
  const keys = MEASURE_KEYS.filter((k) => profit || !measure(k).profit);
  const asked = scope.query.get("metric") as MeasureKey;
  const chosen = keys.includes(asked) ? asked : "net";
  if (profit) await syncBooks(branches.map((b) => b.id));
  const [now, before] = await Promise.all([branchParts(branches, scope.asked, "current", profit), branchParts(branches, scope.asked, "previous", profit)]);
  const old = new Map(before.rows.map((r) => [r.branch.id, r.parts]));
  const total = addParts(now.rows.map((r) => r.parts)), oldTotal = addParts([...old.values()]);
  const m = measure(chosen);
  const ranked = rank(now.rows, chosen);
  const values = ranked.flatMap((r) => r.value ?? []);
  const leaders: MeasureKey[] = keys.filter((k) => ["net", "netProfit", "orders", "rating", "prepTime", "wastage"].includes(k));
  return sheet({
    cards: leaders.map((key) => {
      const spec = measure(key), best = rank(now.rows, key)[0];
      return kpi(key, `Best: ${spec.label}`, spec.unit, best?.value ?? null, spec.help, { text: best?.value === null || !best ? undefined : best.branch.name, lowerIsBetter: spec.lowerIsBetter, previous: best ? spec.of(old.get(best.branch.id)!) : null, href: linkTo(scope, "/comparison", { metric: key }) });
    }),
    charts: [{ id: "ranking", title: m.label, note: `${m.help} ${m.lowerIsBetter ? "Lower is better." : "Higher is better."}`, type: "bars", unit: m.unit, series: [{ key: "value", label: m.label }], drill: { list: "branch", param: "id" }, rows: ranked.filter((r) => r.value !== null).slice(0, 30).map((r) => ({ at: r.branch.id, label: `${r.place}. ${r.branch.name}`, value: r.value })), empty: "No figures in this period." }],
    tables: [
      { id: "ranking", title: `Ranking by ${m.label.toLowerCase()}`, drill: { list: "branch", param: "id" }, columns: [col("place", "Place", "NUMBER"), col("name", "Branch"), col("value", m.label, m.unit), col("before", "Period before", m.unit), share("change", "Change"), ...(m.adds ? [share("share", "Share of all")] : [])],
        rows: ranked.map((r): Row => { const was = m.of(old.get(r.branch.id)!); return { id: r.branch.id, place: r.place, name: r.branch.name, value: r.value, before: was, change: r.value !== null && was !== null ? growth(r.value, was).change : null, ...(m.adds ? { share: r.value === null ? null : contribution(r.value, values) } : {}) }; }),
        total: { value: m.of(total), before: m.of(oldTotal), change: m.of(total) !== null && m.of(oldTotal) !== null ? growth(m.of(total)!, m.of(oldTotal)!).change : null } },
      { id: "all", title: "All figures", note: "The last row is worked out from the sums of all branches. It is not the average of the rows above it.", drill: { list: "branch", param: "id" }, columns: [col("name", "Branch"), ...keys.map((k) => col(k, measure(k).label, measure(k).unit))], rows: now.rows.map((r) => ({ id: r.branch.id, name: r.branch.name, ...Object.fromEntries(keys.map((k) => [k, measure(k).of(r.parts)])) })), total: Object.fromEntries(keys.map((k) => [k, measure(k).of(total)])) },
    ],
    extra: { metric: chosen, metrics: keys.map((k) => ({ key: k, label: measure(k).label })) },
  });
}

export async function trendsSheet(scope: OrgScope): Promise<Sheet> {
  const branches = sellers(scope.branches);
  const { window, actor, now } = scope;
  const grain = grainOf(scope);
  const last: Asked = yearBefore(window, actor.organization.timezone, now);
  const [current, before, year] = await Promise.all([branchParts(branches, scope.asked, "current", false), branchParts(branches, scope.asked, "previous", false), branchParts(branches, last, "current", false)]);
  const leading = rank(current.rows, "net").slice(0, LINES);
  const line = (rows: typeof current.sales.rows, range: { from: string; to: string }) => timeline(rows, range, grain, { net: (r) => r.net });
  const per = leading.map((l) => line(current.sales.rows.filter((r) => r.restaurantId === l.branch.id), window));
  const all = line(current.sales.rows, window), old = line(before.sales.rows, window.previous), past = line(year.sales.rows, { from: last.custom.from!, to: last.custom.to! });
  const daily = new Map(branches.slice(0, LISTED).map((b) => [b.id, line(current.sales.rows.filter((r) => r.restaurantId === b.id), window)]));
  const hasYear = year.sales.total.orders > 0;
  const of = (list: typeof year.rows, id: string) => list.find((r) => r.branch.id === id)!.parts;
  const change = (a: number, b: number) => growth(a, b).change;
  const total = { now: current.sales.total.net, before: before.sales.total.net, year: year.sales.total.net };
  const notices: Notice[] = [...(hasYear ? [] : [{ tone: "info" as const, text: "There are no sales from the same days last year, so nothing is compared with them." }]), ...(branches.length > LINES ? [{ tone: "info" as const, text: `The chart shows the ${LINES} branches with the most revenue. Choose branches above to compare others.` }] : [])];
  return sheet({
    notices,
    cards: [kpi("net", "Revenue", "MONEY", total.now, measure("net").help, { previous: total.before }), kpi("orders", "Orders", "NUMBER", current.sales.total.orders, measure("orders").help, { previous: before.sales.total.orders }), ...(hasYear ? [kpi("year", "Same days last year", "MONEY", total.year, "Revenue of all chosen branches one year earlier."), kpi("yoy", "Change in a year", "PERCENT", change(total.now, total.year), "Revenue now against the same days last year.")] : [])],
    charts: [
      { id: "branches", title: "Revenue by branch", type: "lines", unit: "MONEY", series: leading.map((l) => ({ key: l.branch.id, label: l.branch.name })), rows: all.map((row, i) => ({ at: String(row.at), ...Object.fromEntries(leading.map((l, n) => [l.branch.id, per[n][i]?.net ?? 0])) })) },
      { id: "total", title: "All branches together", type: "columns", unit: "MONEY", series: [{ key: "net", label: "This period" }, { key: "before", label: "Period before" }, ...(hasYear ? [{ key: "year", label: "Last year" }] : [])], rows: all.map((row, i) => ({ at: String(row.at), net: row.net, before: old[i]?.net ?? null, ...(hasYear ? { year: past[i]?.net ?? null } : {}) })) },
    ],
    tables: [
      { id: "growth", title: "Growth by branch", drill: { list: "branch", param: "id" }, columns: [col("name", "Branch"), money("net", "Revenue"), money("before", "Period before"), share("change", "Change"), ...(hasYear ? [money("year", "Same days last year"), share("yoy", "Change in a year")] : [])],
        rows: current.rows.map((r): Row => { const was = of(before.rows, r.branch.id).net, past = of(year.rows, r.branch.id).net; return { id: r.branch.id, name: r.branch.name, net: r.parts.net, before: was, change: change(r.parts.net, was), ...(hasYear ? { year: past, yoy: change(r.parts.net, past) } : {}) }; }),
        total: { net: total.now, before: total.before, change: change(total.now, total.before), ...(hasYear ? { year: total.year, yoy: change(total.now, total.year) } : {}) } },
      { id: "days", title: `Revenue per ${GRAINS[grain].toLowerCase()}`, columns: [col("day", "From", "DATE"), ...branches.slice(0, LISTED).map((b) => money(b.id, b.name)), money("total", "All branches")], rows: all.map((row, i) => ({ id: String(row.at), day: String(row.at), ...Object.fromEntries(branches.slice(0, LISTED).map((b) => [b.id, daily.get(b.id)![i]?.net ?? 0])), total: row.net })) },
    ],
    extra: { grain, grains: GRAINS },
  });
}

export async function dishesSheet(scope: OrgScope): Promise<Sheet> {
  const branches = sellers(scope.branches);
  const ids = branches.map((b) => b.id);
  const [rows, menu] = await Promise.all([
    dishSales(scope.actor.organization.id, branches, scope.asked),
    prisma.$queryRaw<{ id: string; branchId: string; name: string }[]>`
      SELECT COALESCE(s."sourceId", m.id) AS id, m."restaurantId" AS "branchId", m.name FROM "MenuItem" m LEFT JOIN "SharedRecord" s ON s.kind = 'DISH' AND s."targetId" = m.id AND s."organizationId" = ${scope.actor.organization.id}
      WHERE m."restaurantId" = ANY(${ids}::text[]) AND m."isAvailable" AND m."createdAt" < ${scope.window.start}`,
  ]);
  const totals = dishTotals(rows);
  const nameOf = new Map(branches.map((b) => [b.id, b.name]));
  const sold = new Map(rows.map((r) => [`${r.id}|${r.branchId}`, r.quantity]));
  const slow = menu.map((m) => ({ ...m, quantity: sold.get(`${m.id}|${m.branchId}`) ?? 0 })).sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));
  const best = branches.flatMap((b) => rows.filter((r) => r.branchId === b.id).sort((x, y) => y.quantity - x.quantity).slice(0, 5).map((r, i): Row => ({ id: `${b.id}:${r.id}`, branch: b.name, place: i + 1, name: r.name, quantity: r.quantity, revenue: roundMoney(r.revenue) })));
  const top = totals.slice(0, LISTED);
  return sheet({
    notices: [{ tone: "info", text: "A dish shared from the main menu counts as one dish in every branch. A dish a branch added itself counts only there." }],
    cards: [kpi("portions", "Dishes sold", "NUMBER", totals.reduce((s, d) => s + d.quantity, 0), "All portions of served orders."), kpi("kinds", "Different dishes", "NUMBER", totals.length, "Dishes that were sold at least once."), kpi("best", "Best seller", "NUMBER", top[0]?.quantity ?? null, "Most portions over all chosen branches.", { text: top[0]?.name }), kpi("unsold", "Not sold", "NUMBER", slow.filter((s) => !s.quantity).length, "Dishes on the menu of a branch that nobody ordered there in this period.", { lowerIsBetter: true })],
    charts: [{ id: "top", title: "Best sellers of all branches", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Sold" }], rows: top.map((d) => ({ at: d.id, label: d.name, value: d.quantity })), empty: "Nothing was sold in this period." }],
    tables: [
      { id: "compare", title: "Portions by branch", empty: "Nothing was sold in this period.", columns: [col("name", "Dish"), ...branches.slice(0, LISTED).map((b) => count(b.id, b.name)), count("total", "All"), money("revenue", "Revenue")], rows: totals.slice(0, 50).map((d) => ({ id: d.id, name: d.name, ...Object.fromEntries(branches.slice(0, LISTED).map((b) => [b.id, sold.get(`${d.id}|${b.id}`) ?? 0])), total: d.quantity, revenue: d.revenue })) },
      { id: "best", title: "Best sellers of each branch", empty: "Nothing was sold in this period.", columns: [col("branch", "Branch"), count("place", "Place"), col("name", "Dish"), count("quantity", "Sold"), money("revenue", "Revenue")], rows: best },
      { id: "slow", title: "Slow-moving dishes", note: "Dishes that were on the menu before this period began, fewest portions first.", empty: "Every dish is new in this period.", columns: [col("name", "Dish"), col("branch", "Branch"), count("quantity", "Sold")], rows: slow.slice(0, 50).map((s) => ({ id: `${s.branchId}:${s.id}`, name: s.name, branch: nameOf.get(s.branchId) ?? "", quantity: s.quantity })) },
    ],
  });
}

const UNUSUAL = { percent: 40, amount: 1000 };

export async function costsSheet(scope: OrgScope): Promise<Sheet> {
  const { branches } = scope;
  await syncBooks(branches.map((b) => b.id));
  const [now, before] = await Promise.all([profitFigures(branches, scope.asked), profitFigures(branches, scope.asked, "previous")]);
  const grain = grainOf(scope);
  const daily = [...dailyProfit(now.rows, now.accounts)].map(([day, p]) => ({ day, expenses: p.operatingExpenses, goods: p.cogs }));
  const unusual = branches.flatMap((b) => {
    const was = new Map(before.of(b.id).expenseRows.map((r) => [r.code, r.amount]));
    return now.of(b.id).expenseRows.flatMap((r): Row[] => {
      const old = was.get(r.code) ?? 0, extra = roundMoney(r.amount - old);
      return extra >= UNUSUAL.amount && (old <= 0 || (extra / old) * 100 >= UNUSUAL.percent) ? [{ id: `${b.id}:${r.code}`, branch: b.name, account: r.name, amount: r.amount, before: old, extra, change: growth(r.amount, old).change }] : [];
    });
  }).sort((a, b) => Number(b.extra) - Number(a.extra));
  const t = now.total, o = before.total;
  const columns = branches.slice(0, LISTED);
  const waste = await wasteOf(scope);
  return sheet({
    notices: unusual.length ? [{ tone: "warning", text: `${unusual.length} ${unusual.length === 1 ? "cost rose" : "costs rose"} by ${UNUSUAL.percent}% or more against the period before. A higher figure is not a mistake by itself.` }] : [],
    cards: [kpi("expenses", "Expenses", "MONEY", t.operatingExpenses, measure("expenses").help, { previous: o.operatingExpenses, lowerIsBetter: true }), kpi("food", "Food cost", "PERCENT", t.foodCostPercent, measure("foodCost").help, { previous: o.foodCostPercent, lowerIsBetter: true }), kpi("labour", "Labour cost", "PERCENT", t.labourPercent, measure("labour").help, { previous: o.labourPercent, lowerIsBetter: true }), kpi("waste", "Wastage", "MONEY", sumMoney(waste.map((w) => w.value)), measure("wastage").help, { lowerIsBetter: true })],
    charts: [
      { id: "time", title: "Costs over time", type: "columns", unit: "MONEY", series: [{ key: "expenses", label: "Expenses" }, { key: "goods", label: "Ingredients" }], rows: timeline(daily, scope.window, grain, { expenses: (r) => r.expenses, goods: (r) => r.goods }) },
      { id: "waste", title: "Wastage by branch", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Wastage" }], drill: { list: "branch", param: "id" }, rows: waste.slice(0, LISTED).map((w) => ({ at: w.id, label: branches.find((b) => b.id === w.id)?.name ?? "", value: w.value })), empty: "No waste was recorded." },
    ],
    tables: [
      { id: "unusual", title: "Costs that rose", empty: "No cost rose unusually.", note: `At least ${UNUSUAL.percent}% and ${UNUSUAL.amount.toLocaleString("en-US")} more than in the period before.`, columns: [col("branch", "Branch"), col("account", "Account"), money("amount", "Now"), money("before", "Before"), money("extra", "More"), share("change", "Change")], rows: unusual.slice(0, 100) },
      { id: "accounts", title: "Expenses by account", empty: "No expenses in this period.", columns: [col("name", "Account"), ...columns.map((b) => money(b.id, b.name)), money("total", "All branches")], rows: t.expenseRows.map((r) => ({ id: r.code, name: r.name, ...Object.fromEntries(columns.map((b) => [b.id, now.of(b.id).expenseRows.find((x) => x.code === r.code)?.amount ?? 0])), total: r.amount })), total: { total: t.operatingExpenses, ...Object.fromEntries(columns.map((b) => [b.id, now.of(b.id).operatingExpenses])) } },
    ],
    extra: { grain, grains: GRAINS },
  });
}

const wasteOf = async (scope: OrgScope) => (await Promise.all(clocksOf(scope.branches, scope.asked).map(({ ids, window }) => prisma.$queryRaw<{ id: string; value: number }[]>`
  SELECT "restaurantId" AS id, -SUM(SIGN(quantity) * cost)::float8 AS value FROM "StockMovement" WHERE "restaurantId" = ANY(${ids}::text[]) AND type = 'WASTAGE' AND "createdAt" >= ${window.start} AND "createdAt" < ${window.end} GROUP BY 1`)))
  .flat().map((w) => ({ id: w.id, value: roundMoney(w.value) })).sort((a, b) => b.value - a.value);

export async function complaintsSheet(scope: OrgScope): Promise<Sheet> {
  if (!(await cxReady())) return notReady("Complaint figures");
  const branches = sellers(scope.branches);
  const ids = branches.map((b) => b.id);
  const { window } = scope;
  const select = { id: true, restaurantId: true, status: true, priority: true, categoryGroup: true, dishName: true, menuItemId: true, createdAt: true, firstResponseAt: true, resolvedAt: true, satisfaction: true } as const;
  const where = (range: { start: Date; end: Date }) => ({ restaurantId: { in: ids }, onHold: false, createdAt: { gte: range.start, lt: range.end } });
  const [rows, old, recoveries, links, { rows: parts }] = await Promise.all([
    prisma.complaint.findMany({ where: where(window), select }), prisma.complaint.count({ where: where(window.previous) }),
    prisma.serviceRecovery.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: ids }, status: { in: ["APPROVED", "COMPLETED"] }, createdAt: { gte: window.start, lt: window.end } }, _sum: { value: true } }),
    prisma.sharedRecord.findMany({ where: { organizationId: scope.actor.organization.id, kind: "DISH" }, select: { sourceId: true, targetId: true } }),
    branchParts(branches, scope.asked, "current", false),
  ]);
  const minutes = (list: typeof rows, key: "firstResponseAt" | "resolvedAt") => { const all = list.flatMap((r) => (r[key] ? [(r[key]!.getTime() - r.createdAt.getTime()) / 60_000] : [])); return all.length ? roundMoney(all.reduce((s, v) => s + v, 0) / all.length) : null; };
  const answered = (list: typeof rows) => list.filter((r) => r.satisfaction);
  const figures = (list: typeof rows, orders: number, cost: number) => ({
    complaints: list.length, orders, rate: percent(list.length, orders), open: list.filter((r) => isOpenComplaint(r.status)).length, critical: list.filter((r) => r.priority === "CRITICAL").length,
    first: minutes(list, "firstResponseAt"), resolved: percent(list.filter((r) => !isOpenComplaint(r.status)).length, list.length), hours: (() => { const m = minutes(list, "resolvedAt"); return m === null ? null : roundMoney(m / 60); })(),
    recovered: percent(answered(list).filter((r) => r.satisfaction === "SATISFIED").length, answered(list).length), cost,
  });
  const costOf = (id: string) => roundMoney(Number(recoveries.find((r) => r.restaurantId === id)?._sum.value ?? 0));
  const orders = (id: string) => parts.find((p) => p.branch.id === id)?.parts.orders ?? 0;
  const own = branches.map((b): Row => ({ id: b.id, name: b.name, ...figures(rows.filter((r) => r.restaurantId === b.id), orders(b.id), costOf(b.id)) })).sort((a, b) => Number(b.rate ?? 0) - Number(a.rate ?? 0) || Number(b.complaints) - Number(a.complaints));
  const all = figures(rows, branches.reduce((s, b) => s + orders(b.id), 0), sumMoney(branches.map((b) => costOf(b.id))));
  const master = new Map(links.map((l) => [l.targetId, l.sourceId]));
  const dishes = [...Map.groupBy(rows.filter((r) => r.dishName), (r) => (r.menuItemId && (master.get(r.menuItemId) ?? r.menuItemId)) || r.dishName!)].map(([id, list]) => ({ id, name: list[0].dishName!, complaints: list.length, branches: new Set(list.map((r) => r.restaurantId)).size, where: [...new Set(list.map((r) => branches.find((b) => b.id === r.restaurantId)?.name ?? ""))].join(", ") })).sort((a, b) => b.complaints - a.complaints);
  const kinds = [...Map.groupBy(rows, (r) => r.categoryGroup ?? "Other")].map(([name, list]) => ({ at: name, label: name, value: list.length })).sort((a, b) => b.value - a.value);
  const everywhere = dishes.filter((d) => d.branches > 1);
  return sheet({
    notices: everywhere.length ? [{ tone: "warning", text: `Complaints about ${everywhere.slice(0, 3).map((d) => d.name).join(", ")} came from more than one branch. The recipe may be worth checking, not only the kitchen.` }] : [],
    cards: [
      kpi("complaints", "Complaints", "NUMBER", all.complaints, "Received in this period in all chosen branches.", { previous: old, lowerIsBetter: true }), kpi("rate", "Complaint rate", "PERCENT", all.rate, "Complaints as a share of served orders.", { lowerIsBetter: true }), kpi("first", "Time to first answer", "MINUTES", all.first, "Average over all answered complaints.", { lowerIsBetter: true }),
      kpi("resolved", "Resolved", "PERCENT", all.resolved, "Complaints of this period that are closed."), kpi("recovered", "Satisfied afterwards", "PERCENT", all.recovered, "Out of the customers who answered after their complaint was resolved."), kpi("cost", "Cost of making it right", "MONEY", all.cost, "Approved discounts, refunds, free dishes and gifts.", { lowerIsBetter: true }),
    ],
    charts: [{ id: "branches", title: "Complaint rate by branch", type: "bars", unit: "PERCENT", series: [{ key: "value", label: "Complaint rate" }], drill: { list: "branch", param: "id" }, rows: own.filter((r) => r.rate !== null).slice(0, LISTED).map((r) => ({ at: r.id, label: String(r.name), value: Number(r.rate) })), empty: "No orders in this period." }, { id: "kinds", title: "What they were about", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Complaints" }], rows: kinds, empty: "No complaints in this period." }],
    tables: [
      { id: "branches", title: "Branches", note: "Compared by rate, so a busy branch is not blamed for being busy.", drill: { list: "branch", param: "id" }, columns: [col("name", "Branch"), count("complaints", "Complaints"), count("orders", "Orders"), share("rate", "Rate"), count("open", "Open"), count("critical", "Critical"), col("first", "First answer", "MINUTES"), share("resolved", "Resolved"), col("hours", "Time to resolve", "HOURS"), share("recovered", "Satisfied"), money("cost", "Cost")], rows: own, total: all },
      { id: "dishes", title: "Dishes", empty: "No dish was named in a complaint.", columns: [col("name", "Dish"), count("complaints", "Complaints"), count("branches", "Branches"), col("where", "Where")], rows: dishes.slice(0, 50) },
    ],
  });
}

export async function loyaltySheet(scope: OrgScope): Promise<Sheet> {
  if (!(await loyaltyReady())) return notReady("Loyalty figures");
  const branches = sellers(scope.branches);
  const ids = branches.map((b) => b.id);
  type Points = { id: string; earned: number | null; redeemed: number | null; expired: number | null; arrived: number | null; left: number | null };
  const [moves, balances, used] = await Promise.all([
    Promise.all(clocksOf(branches, scope.asked).map((c) => prisma.$queryRaw<Points[]>`
      SELECT e."restaurantId" AS id, SUM(t."pointsDelta") FILTER (WHERE e.type IN ('EARNED', 'REFERRAL_BONUS', 'BIRTHDAY_BONUS', 'CAMPAIGN_BONUS'))::int AS earned, -SUM(t."pointsDelta") FILTER (WHERE e.type = 'REDEEMED')::int AS redeemed, -SUM(t."pointsDelta") FILTER (WHERE e.type = 'EXPIRED')::int AS expired,
        SUM(t."pointsDelta") FILTER (WHERE e."sourceType" = 'BRANCH' AND t."pointsDelta" > 0)::int AS arrived, -SUM(t."pointsDelta") FILTER (WHERE e."sourceType" = 'BRANCH' AND t."pointsDelta" < 0)::int AS left
      FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId" WHERE e."restaurantId" = ANY(${c.ids}::text[]) AND e."createdAt" >= ${c.window.start} AND e."createdAt" < ${c.window.end} GROUP BY 1`)).then((r) => r.flat()),
    prisma.customer.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: ids }, loyaltyPoints: { gt: 0 } }, _sum: { loyaltyPoints: true }, _count: true }),
    Promise.all(clocksOf(branches, scope.asked).map((c) => prisma.$queryRaw<{ id: string; cost: number }[]>`
      SELECT b."restaurantId" AS id, SUM(b.amount + b.delivery)::float8 AS cost FROM "OrderBenefit" b JOIN "Order" o ON o.id = b."orderId"
      WHERE b."restaurantId" = ANY(${c.ids}::text[]) AND b.kind IN ('VOUCHER', 'POINTS') AND b.status = 'USED' AND ${IS_SOLD} AND ${SOLD_AT} >= ${c.window.start} AND ${SOLD_AT} < ${c.window.end} GROUP BY 1`)).then((r) => r.flat()),
  ]);
  const cost = sumMoney(used.map((u) => roundMoney(u.cost)));
  const worth = new Map(await inTurns(ids, async (id) => [id, await valueOfPoint(prisma, id, (await readProgram(prisma, id)).redeem.pointValue)] as const));
  const held = (id: string) => balances.find((b) => b.restaurantId === id)?._sum.loyaltyPoints ?? 0;
  const row = (id: string, name: string): Row => { const m = moves.find((x) => x.id === id), balance = held(id); return { id, name, earned: m?.earned ?? 0, redeemed: m?.redeemed ?? 0, expired: m?.expired ?? 0, arrived: m?.arrived ?? 0, left: m?.left ?? 0, balance, cost: roundMoney(used.find((u) => u.id === id)?.cost ?? 0), owed: roundMoney(balance * worth.get(id)!) }; };
  const rows = branches.map((b) => row(b.id, b.name));
  const sum = (key: string) => roundMoney(rows.reduce((s, r) => s + Number(r[key] ?? 0), 0));
  return sheet({
    notices: [{ tone: "info", text: "A reward used in a branch costs that branch, even when the points were earned elsewhere. Points used elsewhere first move to that branch, so they are never counted twice." }],
    cards: [kpi("earned", "Points earned", "NUMBER", sum("earned"), "From orders and bonuses."), kpi("redeemed", "Points used", "NUMBER", sum("redeemed"), "Turned into rewards."), kpi("cost", "Cost of rewards", "MONEY", cost, "What the rewards took off bills in this period.", { lowerIsBetter: true }), kpi("balance", "Points held", "NUMBER", sum("balance"), "Points customers can still use, today."), kpi("owed", "Value of held points", "MONEY", sum("owed"), "What these points could cost, at the value each branch gives a point today.", { caution: "Estimate", lowerIsBetter: true })],
    charts: [{ id: "cost", title: "Cost of rewards by branch", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Cost" }], rows: rows.map((r) => ({ at: r.id, label: String(r.name), value: Number(r.cost) })).sort((a, b) => b.value - a.value).slice(0, LISTED) }],
    tables: [{ id: "branches", title: "Loyalty by branch", columns: [col("name", "Branch"), count("earned", "Earned"), count("redeemed", "Used"), count("expired", "Expired"), count("arrived", "Came from other branches"), count("left", "Went to other branches"), count("balance", "Held now"), money("cost", "Cost of rewards"), money("owed", "Value held")], rows, total: Object.fromEntries(["earned", "redeemed", "expired", "arrived", "left", "balance", "cost", "owed"].map((k) => [k, sum(k)])) }],
  });
}

export async function campaignsSheet(scope: OrgScope): Promise<Sheet> {
  if (!(await loyaltyReady())) return notReady("Campaign figures");
  const branches = sellers(scope.branches);
  const ids = branches.map((b) => b.id);
  const rows = (await Promise.all(clocksOf(branches, scope.asked).map((c) => prisma.$queryRaw<{ id: string; campaigns: number; people: number; sent: number; read: number; failed: number }[]>`
    SELECT c."restaurantId" AS id, COUNT(DISTINCT c.id)::int AS campaigns, COUNT(DISTINCT m."customerId")::int AS people, COUNT(*) FILTER (WHERE m.status = 'SENT')::int AS sent, COUNT(m."readAt")::int AS read, COUNT(*) FILTER (WHERE m.status = 'FAILED')::int AS failed
    FROM "Campaign" c JOIN "MarketingMessage" m ON m."campaignId" = c.id WHERE c."restaurantId" = ANY(${c.ids}::text[]) AND m."createdAt" >= ${c.window.start} AND m."createdAt" < ${c.window.end} GROUP BY 1`))).flat();
  const linked = await prisma.$queryRaw<{ id: string; orders: number; people: number; sales: number; discount: number }[]>`
    SELECT x.id, COUNT(*)::int AS orders, COUNT(DISTINCT x."customerId")::int AS people, SUM(x.sales)::float8 AS sales, SUM(x.discount)::float8 AS discount FROM (
      SELECT DISTINCT ON (o.id) o."restaurantId" AS id, b."customerId", (o."totalAmount" - o."taxAmount") AS sales, b.amount AS discount
      FROM "Campaign" c JOIN "OrderBenefit" b ON b."refId" = c."offerId" AND b.kind = 'COUPON' AND b.status = 'USED' AND b."createdAt" >= c."startedAt" JOIN "Order" o ON o.id = b."orderId"
      WHERE ${Prisma.sql`o."restaurantId" = ANY(${ids}::text[])`} AND ${IS_SOLD} AND ${SOLD_AT} >= ${scope.window.start} AND ${SOLD_AT} < ${scope.window.end}
        AND EXISTS (SELECT 1 FROM "MarketingMessage" m WHERE m."campaignId" = c.id AND m."customerId" = b."customerId" AND m.status = 'SENT' AND m."sentAt" <= o."createdAt")
      ORDER BY o.id, c."startedAt" DESC) x GROUP BY 1`;
  const row = (id: string, name: string): Row => { const a = rows.find((r) => r.id === id), b = linked.find((r) => r.id === id); return { id, name, campaigns: a?.campaigns ?? 0, people: a?.people ?? 0, sent: a?.sent ?? 0, failed: a?.failed ?? 0, orders: b?.orders ?? 0, used: percent(b?.people ?? 0, a?.people ?? 0), sales: roundMoney(b?.sales ?? 0), discount: roundMoney(b?.discount ?? 0) }; };
  const list = branches.map((b) => row(b.id, b.name));
  const sum = (key: string) => roundMoney(list.reduce((s, r) => s + Number(r[key] ?? 0), 0));
  return sheet({
    notices: [{ tone: "info", text: "An order is linked to a campaign only when a customer who received its message used its coupon. That shows a connection, not proof." }],
    cards: [kpi("sent", "Messages sent", "NUMBER", sum("sent"), "Accepted by the channel."), kpi("orders", "Linked orders", "NUMBER", sum("orders"), "Served orders with a campaign coupon."), kpi("sales", "Linked sales", "MONEY", sum("sales"), "Net value of those orders."), kpi("discount", "Cost of the coupons", "MONEY", sum("discount"), "What the coupons took off.", { lowerIsBetter: true })],
    charts: [{ id: "sales", title: "Linked sales by branch", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Linked sales" }], rows: list.filter((r) => Number(r.sales)).map((r) => ({ at: r.id, label: String(r.name), value: Number(r.sales) })), empty: "No orders are linked to a campaign in this period." }],
    tables: [{ id: "branches", title: "Campaigns by branch", columns: [col("name", "Branch"), count("campaigns", "Campaigns"), count("people", "Recipients"), count("sent", "Sent"), count("failed", "Failed"), count("orders", "Linked orders"), share("used", "Used the coupon"), money("sales", "Linked sales"), money("discount", "Coupon cost")], rows: list, total: Object.fromEntries(["campaigns", "sent", "failed", "orders", "sales", "discount"].map((k) => [k, sum(k)])) }],
  });
}

const TARGET: Record<TargetMetricKey, (p: Parts) => number | null> = {
  NET_SALES: (p) => p.net, OPERATING_PROFIT: (p) => p.operatingProfit, ORDERS: (p) => p.orders, AVERAGE_ORDER: measure("average").of, RETENTION: measure("retention").of, FOOD_COST: measure("foodCost").of,
  WASTAGE: (p) => p.wastage, PREPARATION: measure("prepTime").of, DELIVERY_ON_TIME: measure("onTime").of, SATISFACTION: measure("rating").of,
};

export async function targetsSheet(scope: OrgScope): Promise<Sheet> {
  if (!(await analyticsReady())) return notReady("Targets");
  const branches = sellers(scope.branches), profit = seesProfit(scope);
  const zone = scope.actor.organization.timezone;
  const list = (await prisma.businessTarget.findMany({ where: { restaurantId: { in: branches.map((b) => b.id) }, endDay: { gte: addDays(localDay(scope.now, zone), -92) } }, orderBy: [{ endDay: "desc" }, { createdAt: "desc" }], take: 300 }))
    .filter((t) => Object.hasOwn(TARGET, t.metric) && (profit || !["finance.view", "inventory.costs"].includes(TARGET_METRICS[t.metric as TargetMetricKey].permission)));
  // Goals for the same days are read together, for all branches at once.
  const spans = [...Map.groupBy(list, (t) => `${t.startDay}:${t.endDay}`).values()];
  const actuals = new Map<string, Parts>();
  for (const span of spans) {
    const own = branches.filter((b) => span.some((t) => t.restaurantId === b.id));
    const { rows } = await branchParts(own, { key: "custom", custom: { from: span[0].startDay, to: span[0].endDay } }, "current", profit);
    rows.forEach((r) => actuals.set(`${r.branch.id}:${span[0].startDay}:${span[0].endDay}`, r.parts));
  }
  const rows = list.map((t) => {
    const branch = branches.find((b) => b.id === t.restaurantId)!, metric = t.metric as TargetMetricKey, today = localDay(scope.now, branch.timezone);
    const parts = actuals.get(`${t.restaurantId}:${t.startDay}:${t.endDay}`);
    const actual = t.startDay > today || !parts ? null : TARGET[metric](parts);
    const judged = judgeTarget({ metric, value: Number(t.value), startDay: t.startDay, endDay: t.endDay }, actual, today);
    return { id: t.id, branch: branch.name, name: t.name, figure: TARGET_METRICS[metric].label, from: t.startDay, to: t.endDay, goal: Number(t.value), actual, progress: judged.progress, state: TARGET_STATES[judged.state], key: judged.state };
  });
  const finished = (...states: string[]) => rows.filter((r) => states.includes(r.key)).length;
  return sheet({
    cards: [kpi("all", "Targets", "NUMBER", rows.length, "Set in the branches for now or the last three months."), kpi("good", "Reached or on track", "NUMBER", finished("REACHED", "ON_TRACK"), "Targets that are going well."), kpi("bad", "Behind or missed", "NUMBER", finished("BEHIND", "MISSED", "OVER"), "Targets that need attention.", { lowerIsBetter: true })],
    charts: [{ id: "progress", title: "Progress", type: "bars", unit: "PERCENT", series: [{ key: "value", label: "Progress" }], rows: rows.filter((r) => r.progress !== null).slice(0, LISTED).map((r) => ({ at: r.id, label: `${r.branch}: ${r.name}`, value: r.progress })), empty: "No target has figures yet." }],
    tables: [{ id: "targets", title: "Targets of all branches", empty: "No branch has a target yet. Targets are set in Analytics of each branch.", columns: [col("branch", "Branch"), col("name", "Target"), col("figure", "Figure"), col("from", "From", "DATE"), col("to", "To", "DATE"), count("goal", "Goal"), count("actual", "Now"), share("progress", "Progress"), col("state", "State")], rows: rows.map(({ key, ...r }) => { void key; return r; }) }],
  });
}
