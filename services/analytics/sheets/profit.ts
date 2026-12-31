import "server-only";
import { col, count, kpi, money, share, sheet, type Notice, type Row, type Sheet } from "@/lib/analytics/sheet";
import { growth } from "@/lib/analytics/growth";
import { ACCOUNT } from "@/lib/finance/accounts";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { cashFlow, natural } from "@/lib/finance/statements";
import { unitFactor, type PackSize } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { recipeSummaries } from "@/services/inventory/recipe.service";
import { balances, cashMoves } from "@/services/finance/ledger.service";
import { dailyProfit, profitOf, reconcile, type Accounts, type Gap, type Pnl } from "../books.service";
import { GRAINS, grainFor, timeline } from "@/lib/analytics/buckets";
import { portionsByDay, recipeCosts } from "../dishes.service";
import type { Scope, Sees } from "../context";

const WAGES: string[] = [ACCOUNT.salaries, ACCOUNT.bonuses];

/** Wages stay out of sight for people who may not see salaries: they are folded into the other expenses. */
export function expenseLines(pnl: Pnl, sees: Sees) {
  if (sees.salaries) return pnl.expenseRows;
  const [wages, rest] = [pnl.expenseRows.filter((r) => WAGES.includes(r.code)), pnl.expenseRows.filter((r) => !WAGES.includes(r.code))];
  return wages.length ? [...rest, { code: "other", name: "Other running costs", amount: sumMoney(wages.map((r) => r.amount)) }] : rest;
}

export const gapNotices = (gaps: readonly Gap[], opened: boolean): Notice[] => [
  ...(gaps.length ? [{ tone: "warning" as const, text: `The profit below is an estimate. ${gaps.map((g) => g.text).join(" ")}` }] : []),
  ...(opened ? [] : [{ tone: "info" as const, text: "The finance module has not been started, so these figures are worked out from orders, stock and approved expenses by the same rules." }]),
];

const both = (scope: Scope) => Promise.all([profitOf(scope.restaurantId, scope.window, scope.profile.timezone), profitOf(scope.restaurantId, scope.window.previous, scope.profile.timezone)]);

export function profitTimeline(scope: Scope, rows: Awaited<ReturnType<typeof profitOf>>["rows"], accounts: Accounts) {
  const grain = grainFor(scope.window.days);
  const days = [...dailyProfit(rows, accounts)].map(([day, p]) => ({ day, ...p }));
  return { grain, lines: timeline(days, scope.window, grain, { net: (d) => d.netSales, cogs: (d) => d.cogs, gross: (d) => d.grossProfit, expenses: (d) => d.operatingExpenses, operating: (d) => d.operatingProfit }) };
}

export async function profitOverview(scope: Scope): Promise<Sheet> {
  const [[now, before], books] = await Promise.all([both(scope), reconcile(scope.restaurantId, scope.window, scope.profile.timezone)]);
  const { pnl } = now;
  const { grain, lines } = profitTimeline(scope, now.rows, now.accounts);
  const old = before.pnl;
  const estimate = now.gaps.length ? "Estimate" : undefined;
  return sheet({
    notices: gapNotices(now.gaps, now.opened),
    cards: [
      kpi("net", "Net sales", "MONEY", pnl.netSales, "Gross sales minus discounts and refunds, without tax.", { previous: old.netSales, spark: lines.map((l) => l.net), drill: { list: "orders" } }),
      kpi("gross", "Gross profit", "MONEY", pnl.grossProfit, "Net sales minus the ingredients used to make the food.", { previous: old.grossProfit, spark: lines.map((l) => l.gross), caution: now.gaps.some((g) => g.key === "NO_STOCK" || g.key === "MISSING_COST") ? "Ingredient costs are incomplete" : undefined }),
      kpi("grossMargin", "Gross profit margin", "PERCENT", pnl.grossMargin, "Gross profit as a share of net sales.", { previous: old.grossMargin }),
      kpi("operating", "Operating profit", "MONEY", pnl.operatingProfit, "Gross profit minus running costs such as wages, rent, bills, waste and rider pay.", { previous: old.operatingProfit, spark: lines.map((l) => l.operating), caution: estimate }),
      kpi("netProfit", now.gaps.length ? "Estimated net profit" : "Recorded net profit", "MONEY", pnl.netProfit, "Operating profit plus other income, minus income tax that was entered.", { previous: old.netProfit, caution: estimate }),
      kpi("food", "Food cost", "PERCENT", pnl.foodCostPercent, "Ingredients used as a share of net sales.", { previous: old.foodCostPercent, lowerIsBetter: true }),
    ],
    charts: [{ id: "profit", title: `${GRAINS[grain]} net sales and operating profit`, type: "columns", unit: "MONEY", series: [{ key: "net", label: "Net sales" }, { key: "operating", label: "Operating profit" }], rows: lines, note: "Expenses count on the date of the bill, so a month's rent lowers one day." }],
    tables: [
      { id: "steps", title: "From sales to profit", columns: [col("name", "Line"), money("now", "This period"), money("before", "Period before"), share("change", "Change"), share("share", "Of net sales")],
        rows: ([["Gross sales", "grossSales", 1], ["Discounts", "discounts", -1], ["Refunds", "salesReturns", -1], ["Net sales", "netSales", 1], ["Ingredients and stock costs", "cogs", -1], ["Gross profit", "grossProfit", 1], ["Operating expenses", "operatingExpenses", -1], ["Operating profit", "operatingProfit", 1], ["Other income", "otherIncome", 1], ["Income tax", "incomeTax", -1], [now.gaps.length ? "Estimated net profit" : "Net profit", "netProfit", 1]] as const)
          .map(([name, key, sign]) => ({ id: key, name, now: roundMoney(pnl[key] * sign), before: roundMoney(old[key] * sign), change: growth(pnl[key], old[key]).change, share: percent(pnl[key] * sign, pnl.netSales) })) },
      { id: "check", title: "Do the figures agree?", note: "The analytics compared with the other parts of the app for the same days.", columns: [col("name", "Figure"), money("analytics", "Analytics"), money("other", "Other source"), col("source", "Source"), money("difference", "Difference"), col("state", "Result"), col("note", "Possible reason")],
        rows: books.checks.map((c) => ({ id: c.name, ...c, ok: c.ok ? 1 : 0, state: c.ok ? (c.difference ? "Explained" : "Agrees") : "Differs", note: c.difference ? c.note : null })) as Row[] },
    ],
  });
}

export async function incomeAndExpenses(scope: Scope, sees: Sees): Promise<Sheet> {
  const [now, before] = await both(scope);
  const { pnl } = now;
  const lines = (list: { code: string; name: string; amount: number }[], old: typeof list, whole: number) =>
    [...new Map([...list, ...old].map((r) => [r.code, r.name]))].map(([code, name]) => { const [a, b] = [list, old].map((l) => l.find((r) => r.code === code)?.amount ?? 0); return { id: code, name, now: a, before: b, change: growth(a, b).change, share: percent(a, whole) }; }).sort((a, b) => b.now - a.now);
  const costs = expenseLines(pnl, sees);
  const columns = [col("name", "Account"), money("now", "This period"), money("before", "Period before"), share("change", "Change"), share("share", "Share")];
  const income = [...pnl.sales, ...(pnl.otherIncome ? [{ code: ACCOUNT.otherIncome, name: "Other income", amount: pnl.otherIncome }] : [])];
  return sheet({
    notices: gapNotices(now.gaps, now.opened),
    cards: [
      kpi("income", "Income", "MONEY", sumMoney([pnl.netSales, pnl.otherIncome]), "Net sales and other income.", { previous: sumMoney([before.pnl.netSales, before.pnl.otherIncome]) }),
      kpi("expenses", "Operating expenses", "MONEY", pnl.operatingExpenses, "Every approved running cost of the period, paid or not.", { previous: before.pnl.operatingExpenses, lowerIsBetter: true, drill: { list: "expenses" } }),
      kpi("ratio", "Expenses as a share of sales", "PERCENT", percent(pnl.operatingExpenses, pnl.netSales), "Operating expenses divided by net sales.", { previous: percent(before.pnl.operatingExpenses, before.pnl.netSales), lowerIsBetter: true }),
    ],
    charts: [{ id: "expenses", title: "Operating expenses by account", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Amount" }], rows: costs.filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount).map((r) => ({ at: r.code, label: r.name, value: r.amount })), drill: { list: "expenses", param: "category" }, empty: "No approved expenses in this period." }],
    tables: [
      { id: "income", title: "Income", columns, rows: lines(income, [...before.pnl.sales, { code: ACCOUNT.otherIncome, name: "Other income", amount: before.pnl.otherIncome }].filter((r) => r.amount), pnl.grossSales) },
      { id: "expenses", title: "Operating expenses", columns, drill: { list: "expenses", param: "category" }, rows: lines(costs, expenseLines(before.pnl, sees), pnl.operatingExpenses), total: { now: pnl.operatingExpenses, before: before.pnl.operatingExpenses }, empty: "No approved expenses in this period." },
    ],
  });
}

export async function costAnalysis(scope: Scope, sees: Sees): Promise<Sheet> {
  const { restaurantId, window } = scope;
  const [[now, before], used] = await Promise.all([
    both(scope),
    prisma.$queryRaw<{ id: string; name: string; unit: string; quantity: number; cost: number; before: number }[]>`
      SELECT i.id, i.name, i."baseUnit" AS unit, (-SUM(s.quantity) FILTER (WHERE s."createdAt" >= ${window.start}))::float8 AS quantity, COALESCE(SUM(s.cost) FILTER (WHERE s."createdAt" >= ${window.start}), 0)::float8 AS cost,
        COALESCE(SUM(s.cost) FILTER (WHERE s."createdAt" < ${window.previous.end}), 0)::float8 AS before
      FROM "StockMovement" s JOIN "Ingredient" i ON i.id = s."ingredientId" WHERE s."restaurantId" = ${restaurantId} AND s.type = 'CONSUMPTION' AND s."createdAt" >= ${window.previous.start} AND s."createdAt" < ${window.end}
      GROUP BY 1, 2, 3 ORDER BY 5 DESC`,
  ]);
  const { pnl } = now, old = before.pnl;
  const prime = (p: Pnl) => percent(sumMoney([p.cogs, p.labour]), p.netSales);
  return sheet({
    notices: gapNotices(now.gaps, now.opened),
    cards: [
      kpi("cogs", "Cost of goods sold", "MONEY", pnl.cogs, "Ingredients taken from stock for orders, plus stock corrections.", { previous: old.cogs, lowerIsBetter: true }),
      kpi("food", "Food cost", "PERCENT", pnl.foodCostPercent, "Cost of goods sold as a share of net sales.", { previous: old.foodCostPercent, lowerIsBetter: true }),
      ...(sees.salaries ? [kpi("labour", "Payroll cost", "MONEY", pnl.labour, "Approved salaries and bonuses dated in this period.", { previous: old.labour, lowerIsBetter: true }), kpi("labourShare", "Labour cost", "PERCENT", pnl.labourPercent, "Payroll cost as a share of net sales.", { previous: old.labourPercent, lowerIsBetter: true }),
        kpi("prime", "Prime cost", "PERCENT", prime(pnl), "Food cost and wages together, as a share of net sales.", { previous: prime(old), lowerIsBetter: true })] : []),
    ],
    charts: [{ id: "ingredients", title: "Ingredients that cost the most", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Cost" }], rows: used.filter((u) => u.cost > 0).slice(0, 10).map((u) => ({ at: u.id, label: u.name, value: roundMoney(u.cost) })), empty: "No ingredients were taken from stock in this period." }],
    tables: [
      { id: "costs", title: "Cost of goods sold", columns: [col("name", "Account"), money("amount", "Amount"), share("share", "Of net sales")], rows: pnl.costRows.map((r) => ({ id: r.code, name: r.name, amount: r.amount, share: percent(r.amount, pnl.netSales) })), total: { amount: pnl.cogs } },
      { id: "used", title: "Ingredients used in orders", columns: [col("name", "Ingredient"), count("quantity", "Used"), col("unit", "Unit"), money("cost", "Cost"), share("share", "Share"), share("change", "Change")], rows: used.filter((u) => u.cost || u.quantity).map((u) => ({ id: u.id, name: u.name, quantity: Math.round((u.quantity ?? 0) * 100) / 100, unit: u.unit, cost: roundMoney(u.cost), share: percent(u.cost, sumMoney(used.map((x) => x.cost))), change: growth(u.cost, u.before).change })), total: { cost: sumMoney(used.map((u) => u.cost)) } },
    ],
  });
}

export async function cashFlowSheet(scope: Scope): Promise<Sheet> {
  const { restaurantId, window } = scope;
  const { opened } = await profitOf(restaurantId, window, scope.profile.timezone);
  if (!opened) return sheet({ notices: [{ tone: "warning", text: "Cash flow needs the finance module, because it follows the opening balance of every cash and bank account. Start it under Finance, Settings." }] });
  const [before, after, moves] = await Promise.all([balances(restaurantId, { end: window.start }), balances(restaurantId, { end: window.end }), cashMoves(restaurantId, window.start, window.end)]);
  const cash = (list: typeof before) => list.filter((b) => b.isCash);
  const flow = cashFlow(sumMoney(cash(before).map(natural)), moves);
  const line = (id: string, name: string, value: number) => ({ id, name, value });
  return sheet({
    cards: [
      kpi("in", "Money in", "MONEY", flow.inflow, "Everything that raised a cash or bank account."), kpi("out", "Money out", "MONEY", flow.outflow, "Everything that lowered a cash or bank account.", { lowerIsBetter: true }),
      kpi("net", "Change in cash", "MONEY", flow.net, "Money in minus money out."), kpi("closing", "Cash at the end", "MONEY", flow.closing, "All cash, wallet and bank accounts on the last day."),
    ],
    tables: [
      { id: "flow", title: "Cash flow", columns: [col("name", "Line"), money("value", "Amount")], rows: [line("opening", "Cash at the start", flow.opening), line("operating", "From running the restaurant", flow.operating), line("investing", "From buying or selling equipment", flow.investing), line("financing", "From the owner and loans", flow.financing), line("closing", "Cash at the end", flow.closing)] },
      { id: "accounts", title: "Cash and bank accounts", columns: [col("name", "Account"), money("start", "Start"), money("end", "End"), money("change", "Change")],
        rows: cash(after).map((b) => { const start = natural(before.find((x) => x.code === b.code)!), end = natural(b); return { id: b.code, name: b.name, start, end, change: sumMoney([end, -start]) }; }), total: { start: flow.opening, end: flow.closing, change: flow.net } },
    ],
  });
}

const FIXED = ["6000", "6040", ACCOUNT.salaries, "6420", "6510", "6530"];

/** Sensible starting numbers for the calculator, taken from the period. They can all be changed. */
export async function breakEvenSheet(scope: Scope, sees: Sees): Promise<Sheet> {
  const { pnl, gaps, opened } = await profitOf(scope.restaurantId, scope.window, scope.profile.timezone);
  const { dishes, items } = await recipeCosts(scope.restaurantId);
  const sold = Map.groupBy(await portionsByDay(scope.restaurantId, scope.window, scope.profile.timezone), (r) => r.id);
  const fixed = sumMoney(pnl.expenseRows.filter((r) => FIXED.includes(r.code)).map((r) => r.amount));
  return sheet({
    notices: gapNotices(gaps, opened),
    extra: {
      fixedCosts: sees.salaries ? fixed : pnl.operatingExpenses, fixedNote: sees.salaries ? "Rent, wages, internet, software, insurance and depreciation of the chosen period." : "All operating expenses of the chosen period.",
      days: scope.window.days, netSales: pnl.netSales, variableShare: percent(pnl.cogs, pnl.netSales),
      dishes: items.map((i) => { const c = dishes.get(i.id)!; return { id: i.id, name: i.name, price: Number(i.basePrice), cost: c.ingredients === null ? null : roundMoney(c.ingredients + c.packaging), sold: (sold.get(i.id) ?? []).reduce((s, r) => s + r.portions, 0) }; }).sort((a, b) => b.sold - a.sold),
    },
  });
}

function buyingUnit(i: { purchaseUnit: string; baseUnit: string; packSizes: unknown }) {
  try { return { unit: i.purchaseUnit, factor: unitFactor(i.purchaseUnit, i.baseUnit, i.packSizes as PackSize[]) }; } catch { return { unit: i.baseUnit, factor: 1 }; }
}

/** Everything the what-if screens start from. Read only. */
export async function simulatorSheet(scope: Scope): Promise<Sheet> {
  const [{ recipes, items }, portions] = await Promise.all([recipeSummaries(scope.restaurantId), portionsByDay(scope.restaurantId, scope.window, scope.profile.timezone)]);
  const sold = new Map([...Map.groupBy(portions, (r) => r.id)].map(([id, list]) => [id, list.reduce((s, r) => s + r.portions, 0)]));
  const { dishes } = await recipeCosts(scope.restaurantId);
  const ingredients = await prisma.ingredient.findMany({ where: { restaurantId: scope.restaurantId, isActive: true }, select: { id: true, name: true, baseUnit: true, purchaseUnit: true, packSizes: true, averageCost: true }, orderBy: { name: "asc" } });
  return sheet({
    notices: [{ tone: "info", text: "This is a calculator. It never changes menu prices, recipes, stock or orders." }],
    extra: {
      dishes: items.map((i) => { const c = dishes.get(i.id)!; return { id: i.id, name: i.name, price: Number(i.basePrice), ingredients: c.ingredients, packaging: c.packaging, sold: sold.get(i.id) ?? 0 }; }).sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name)),
      // People think in the unit they buy in, such as a price per kilogram.
      ingredients: ingredients.map((i) => ({ id: i.id, name: i.name, ...buyingUnit(i), cost: Number(i.averageCost) })),
      uses: recipes.filter((r) => r.menuItemId && !r.isTemplate && !r.modifierName).flatMap((r) => r.lines.map((l) => ({ ingredientId: l.ingredientId, menuItemId: r.menuItemId!, dish: r.variantName ? `${r.name} (${r.variantName})` : r.name, quantity: l.quantity, wastagePercent: r.wastagePercent, sold: sold.get(r.menuItemId!) ?? 0, price: r.price }))),
    },
  });
}

