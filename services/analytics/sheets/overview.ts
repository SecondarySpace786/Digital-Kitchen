import "server-only";
import { col, kpi, count, share, sheet, show, type Card, type Notice, type Row, type Sheet } from "@/lib/analytics/sheet";
import { hrefOf, type PageKey } from "@/lib/analytics/pages";
import { TARGET_STATES } from "@/lib/analytics/targets";
import { roundMoney, sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { cxReady } from "@/services/cx/ready";
import { CLOSED_COMPLAINTS } from "@/lib/cx/complaints";
import { payables, receivables } from "@/services/finance/analysis.service";
import { listAlerts } from "../alerts.service";
import { freshLedger, profitOf } from "../books.service";
import { grainFor, GRAINS, timeline } from "@/lib/analytics/buckets";
import type { Scope, Sees } from "../context";
import type { Range } from "../facts.service";
import { forecastOf, FORECASTS, type ForecastKey } from "../forecast.service";
import { healthHistory, healthOf } from "../health.service";
import { insightsOf } from "../insights.service";
import { customerRows, guestRating, summarizeCustomers } from "../customers.service";
import { readSettings } from "../settings.service";
import { targetRows } from "../targets.service";
import { stockValues } from "./operations";
import { gapNotices, profitTimeline } from "./profit";
import { salesOf } from "./sales";

const tipsOf = async (restaurantId: string, range: Range) => Number((await prisma.payment.aggregate({ where: { restaurantId, status: "SUCCEEDED", createdAt: { gte: range.start, lt: range.end } }, _sum: { tipAmount: true } }))._sum.tipAmount ?? 0);

export async function dashboard(scope: Scope, sees: Sees): Promise<Sheet> {
  const { restaurantId, window, profile } = scope;
  const zone = profile.timezone;
  const [[rows, before], people, peopleBefore, rating, ratingBefore, tips, tipsBefore, books, booksBefore, stock, due, owed, complaints] = await Promise.all([
    salesOf(scope), customerRows(restaurantId, window), customerRows(restaurantId, window.previous), guestRating(restaurantId, window), guestRating(restaurantId, window.previous), tipsOf(restaurantId, window), tipsOf(restaurantId, window.previous),
    sees.profit ? profitOf(restaurantId, window, zone) : null, sees.profit ? profitOf(restaurantId, window.previous, zone) : null, sees.costs || sees.profit ? stockValues(restaurantId, window.start) : null,
    sees.profit ? freshLedger(restaurantId).then(() => receivables(restaurantId)) : null, sees.salaries ? payables(restaurantId) : null,
    sees.complaints && (await cxReady()) ? prisma.complaint.count({ where: { restaurantId, onHold: false, status: { notIn: CLOSED_COMPLAINTS } } }) : null,
  ]);
  const period: Record<string, string> = window.key === "custom" ? { period: "custom", from: window.from, to: window.to } : { period: window.key };
  const to = (page: PageKey, tab: string) => ({ href: hrefOf(page, tab, period) });
  const sum = (list: typeof rows, key: "gross" | "net" | "discount" | "refund" | "tax" | "service") => sumMoney(list.map((r) => r[key]));
  const orders = (list: typeof rows) => list.reduce((s, r) => s + r.orders, 0);
  const average = (list: typeof rows) => (orders(list) ? roundMoney(sum(list, "net") / orders(list)) : null);
  const delivery = (list: typeof rows) => sumMoney(list.filter((r) => r.channel === "DELIVERY").map((r) => r.net));
  const grain = grainFor(window.days);
  const line = timeline(rows, window, grain, { gross: (r) => r.gross, net: (r) => r.net, discount: (r) => r.discount, refund: (r) => r.refund, orders: (r) => r.orders, delivery: (r) => (r.channel === "DELIVERY" ? r.net : 0) });
  const spark = (key: "gross" | "net" | "discount" | "refund" | "orders" | "delivery") => line.map((l) => l[key]);
  const profit = books && profitTimeline(scope, books.rows, books.accounts).lines;
  const [p, old] = [books?.pnl, booksBefore?.pnl];
  const estimate = books?.gaps.length ? "Estimate" : undefined;
  const customers = summarizeCustomers(people);
  const cards: Card[] = [
    ...(sees.sales || sees.profit ? [
      kpi("gross", "Gross sales", "MONEY", sum(rows, "gross"), "Food, service charge and delivery fees on served orders, before discounts and without tax.", { previous: sum(before, "gross"), spark: spark("gross"), drill: { list: "orders" } }),
      kpi("net", "Net sales", "MONEY", sum(rows, "net"), "Gross sales minus discounts and refunds.", { previous: sum(before, "net"), spark: spark("net"), drill: { list: "orders" } }),
    ] : []),
    ...(p && old ? [
      kpi("revenue", "Total revenue", "MONEY", sumMoney([p.netSales, p.otherIncome]), "Net sales plus other income entered in the finance module.", { previous: sumMoney([old.netSales, old.otherIncome]), ...to("profit", "income") }),
      kpi("grossProfit", "Gross profit", "MONEY", p.grossProfit, "Net sales minus the ingredients used to make the food.", { previous: old.grossProfit, spark: profit?.map((l) => l.gross), ...to("profit", "overview") }),
      kpi("margin", "Gross profit margin", "PERCENT", p.grossMargin, "Gross profit as a share of net sales.", { previous: old.grossMargin, ...to("profit", "overview") }),
      kpi("operating", "Operating profit", "MONEY", p.operatingProfit, "Gross profit minus running costs such as wages, rent and bills.", { previous: old.operatingProfit, spark: profit?.map((l) => l.operating), caution: estimate, ...to("profit", "overview") }),
      kpi("netProfit", estimate ? "Estimated net profit" : "Recorded net profit", "MONEY", p.netProfit, estimate ? "Some costs of this period are missing, so this is not the final profit yet." : "Operating profit plus other income, minus income tax that was entered.", { previous: old.netProfit, caution: estimate, ...to("profit", "overview") }),
      kpi("expenses", "Total expenses", "MONEY", p.operatingExpenses, "Every approved running cost of the period, paid or not. Ingredients are counted separately.", { previous: old.operatingExpenses, spark: profit?.map((l) => l.expenses), lowerIsBetter: true, drill: { list: "expenses" } }),
      kpi("food", "Food cost", "PERCENT", p.cogs ? p.foodCostPercent : null, "Ingredients used as a share of net sales.", { previous: old.cogs ? old.foodCostPercent : null, lowerIsBetter: true, ...to("profit", "costs") }),
    ] : []),
    ...(p && old && sees.salaries ? [kpi("payroll", "Payroll cost", "MONEY", p.labour, "Approved salaries and bonuses dated in this period.", { previous: old.labour, lowerIsBetter: true, ...to("profit", "costs") })] : []),
    kpi("orders", "Completed orders", "NUMBER", orders(rows), "Orders that were served.", { previous: orders(before), spark: spark("orders"), drill: { list: "orders" } }),
    kpi("average", "Average order value", "MONEY", average(rows), "Net sales divided by completed orders.", { previous: average(before), ...to("sales", "orders") }),
    kpi("discounts", "Discounts", "MONEY", sum(rows, "discount"), "Every price reduction on served orders.", { previous: sum(before, "discount"), spark: spark("discount"), lowerIsBetter: true, drill: { list: "orders", params: { discounted: "1" } } }),
    kpi("refunds", "Refunds", "MONEY", sum(rows, "refund"), "Money returned for served orders, without tax, on the day it was returned.", { previous: sum(before, "refund"), spark: spark("refund"), lowerIsBetter: true, drill: { list: "refunds" } }),
    kpi("tax", "Taxes collected", "MONEY", sum(rows, "tax"), "Tax charged on served orders. It belongs to the state and is not part of your sales.", { previous: sum(before, "tax"), drill: { list: "orders" } }),
    kpi("service", "Service charges", "MONEY", sum(rows, "service"), "Service charge on served orders. Already part of gross sales.", { previous: sum(before, "service"), drill: { list: "orders" } }),
    kpi("tips", "Tips", "MONEY", tips, "Left by guests for the staff. Not part of your sales.", { previous: tipsBefore, drill: { list: "payments" } }),
    kpi("delivery", "Delivery revenue", "MONEY", delivery(rows), "Net sales of delivery orders, with delivery fees. Already part of net sales.", { previous: delivery(before), spark: spark("delivery"), drill: { list: "orders", params: { channel: "DELIVERY" } } }),
    ...(due ? [kpi("receivable", "Owed to you", "MONEY", sumMoney(due.map((d) => d.remaining)), "Unpaid bills and cash still held by riders, today.", { href: "/dashboard/finance/receivables", lowerIsBetter: true })] : []),
    ...(owed ? [kpi("payable", "You owe", "MONEY", sumMoney(owed.map((d) => d.remaining)), "Unpaid suppliers, bills, wages and rider pay, today.", { href: "/dashboard/finance/payables", lowerIsBetter: true })] : []),
    ...(stock ? [kpi("stock", "Stock value", "MONEY", stock.now, "What is on the shelves today, at the price it was bought for.", to("operations", "inventory"))] : []),
    kpi("retention", "Customer retention", "PERCENT", customers.repeatRate, "Known customers of this period with at least two orders so far. Guests without a name are not counted.", { previous: summarizeCustomers(peopleBefore).repeatRate, ...to("customers", "retention") }),
    kpi("satisfaction", "Guest rating", "RATING", rating.rating, `Average of ${rating.reviews} review${rating.reviews === 1 ? "" : "s"} in this period, out of 5.`, { previous: ratingBefore.rating, href: "/dashboard/reviews" }),
    ...(complaints !== null ? [kpi("complaints", "Open complaints", "NUMBER", complaints, "Complaints that are not resolved yet, today.", { lowerIsBetter: true, href: "/dashboard/complaints" })] : []),
  ];
  return sheet({
    notices: books ? gapNotices(books.gaps, books.opened) : [], cards,
    charts: [
      { id: "sales", title: `${GRAINS[grain]} net sales`, type: "columns", unit: "MONEY", series: [{ key: "net", label: "Net sales" }], rows: line, drill: { list: "orders", param: grain === "day" ? "day" : "bucket" } },
      ...(profit ? [{ id: "profit", title: `${GRAINS[grain]} operating profit`, type: "columns" as const, unit: "MONEY" as const, series: [{ key: "operating", label: "Operating profit" }], rows: profit, note: "Bills count on their date, so a month's rent lowers one day." }] : []),
    ],
  });
}

export async function healthSheet(scope: Scope): Promise<Sheet> {
  const { health: rules } = await readSettings(scope.restaurantId);
  const [now, history] = await Promise.all([healthOf(scope, rules), healthHistory(scope, rules)]);
  const notices: Notice[] = now.state === "NOT_ENOUGH" ? [{ tone: "warning", text: `Only ${now.coverage}% of the score can be worked out from your records. At least 50% is needed, so no score is shown.` }]
    : now.state === "PROVISIONAL" ? [{ tone: "info", text: `This score is provisional: it covers ${now.coverage}% of the weights. The parts without figures are left out, not counted as zero.` }] : [];
  const suffix = (value: number | null, unit: string) => (value === null ? "No figure" : `${Math.round(value * 100) / 100}${unit}`);
  return sheet({
    notices, cards: [kpi("score", "Business health score", "NUMBER", now.score, "Each part gets 0 to 100 points between its two limits. The score is their weighted average.", now.state === "PROVISIONAL" ? { caution: "Provisional" } : {}), kpi("coverage", "Covered by your records", "PERCENT", now.coverage, "Share of the weights with enough figures.")],
    charts: [{ id: "history", title: "Score of the last six 30-day periods", type: "columns", unit: "NUMBER", series: [{ key: "score", label: "Score" }], rows: history.map((h) => ({ at: h.to, score: h.score })), note: "Worked out again from the records of each period with today's settings.", empty: "There is not enough history for a score yet." }],
    tables: [{ id: "parts", title: "How the score is made", columns: [col("name", "Part"), col("measure", "Measured by"), col("value", "Your figure"), col("scale", "0 to 100 points"), count("score", "Points"), share("weight", "Weight"), share("share", "Used weight"), col("note", "Note")],
      rows: now.parts.map((p): Row => ({ id: p.key, name: p.label, measure: p.measure, value: p.applies ? suffix(p.value, p.unit) : "Not used", scale: `${p.bad}${p.unit} to ${p.good}${p.unit}`, score: p.applies ? p.score : null, weight: p.weight, share: p.share, note: p.note })) }],
    extra: { ...now, history, rules },
  });
}

export async function insightSheet(scope: Scope, sees: Sees): Promise<Sheet> {
  const [insights, alerts] = await Promise.all([insightsOf(scope, sees), listAlerts(scope.actor)]);
  return sheet({
    notices: [{ tone: "info", text: "These sentences are made from your own records by fixed rules. They point at something to look into and never change anything." }],
    tables: [
      { id: "insights", title: "What stands out", empty: "Nothing stands out in this period.", columns: [col("text", "What"), col("detail", "Figures")], rows: insights.map((i) => ({ id: i.id, text: i.text, detail: i.detail })) },
      { id: "alerts", title: "Alerts waiting for a review", empty: "No alerts are waiting.", columns: [col("day", "Day", "DATE"), col("title", "Alert"), col("explanation", "What was seen"), col("state", "State")], rows: alerts.alerts.map((a) => ({ id: a.id, day: a.day, title: a.title, explanation: a.explanation, state: a.status === "OPEN" ? "New" : "In review" })) },
    ],
    extra: { insights },
  });
}

export async function targetSheet(scope: Scope): Promise<Sheet> {
  const rows = await targetRows(scope.actor, scope.now);
  const say = (value: number | null, unit: "MONEY" | "NUMBER" | "PERCENT" | "MINUTES" | "RATING") => show(value, unit, scope.profile.currency);
  return sheet({ tables: [{ id: "targets", title: "Targets", empty: "No targets yet.", columns: [col("name", "Target"), col("metric", "Figure"), col("dates", "Dates"), col("goal", "Goal"), col("actual", "So far"), share("progress", "Progress"), col("remaining", "Left"), col("state", "State")], rows: rows.map((t) => ({ id: t.id, name: t.name, metric: t.label, dates: `${t.startDay} to ${t.endDay}`, goal: say(t.value, t.unit), actual: say(t.actual, t.unit), progress: t.progress, remaining: say(t.remaining, t.unit), state: TARGET_STATES[t.state] })) }] });
}

const HORIZONS = { tomorrow: 1, week: 7, month: 30 } as const;

export async function forecastSheet(scope: Scope, query: URLSearchParams, sees: Sees): Promise<Sheet> {
  const asked = query.get("metric") as ForecastKey, ahead = query.get("horizon") as keyof typeof HORIZONS;
  const metric: ForecastKey = asked in FORECASTS ? asked : "sales";
  const horizon = HORIZONS[ahead in HORIZONS ? ahead : "week"];
  const view = await forecastOf(scope, metric, horizon);
  const { forecast: f } = view;
  const unit = metric === "sales" ? "MONEY" : "NUMBER";
  const used = f.method === "LAST_WEEK" ? f.accuracy.baseline : f.accuracy.method;
  const total = sumMoney(f.days.map((d) => d.value));
  const kitchen = sees.stock || sees.costs || sees.sales;
  return sheet({
    notices: [
      ...(f.enough ? [] : [{ tone: "warning" as const, text: `A forecast needs ${f.needed} days of history. There are ${f.historyDays}.` }]),
      { tone: "info", text: "A forecast is an estimate from past days. It does not know about holidays, weather or events, and it never buys, reserves or deducts anything." },
    ],
    cards: f.enough ? [
      kpi("total", `Expected ${FORECASTS[metric].toLowerCase()}, next ${horizon === 1 ? "day" : `${horizon} days`}`, unit, unit === "NUMBER" ? Math.round(total) : total, "Sum of the days below.", { caution: "Forecast" }),
      kpi("wape", "Typical error per day", "PERCENT", used?.wape ?? null, used ? `Measured on ${used.days} past days, each forecast only from the days before it.` : "There were too few past days to measure it.", { lowerIsBetter: true }),
      kpi("mae", "Average miss per day", unit, used?.mae ?? null, "How far those test forecasts were off on average.", { lowerIsBetter: true }),
      kpi("baseline", "Error of simply repeating last week", "PERCENT", f.accuracy.baseline?.wape ?? null, "The yardstick. The method with the smaller error is used.", { lowerIsBetter: true }),
    ] : [],
    tables: [
      { id: "days", title: "Forecast by day", empty: "There is not enough history yet.", note: f.rangeCovers === null ? undefined : `In the test, ${Math.round(f.rangeCovers)}% of the days were inside the range.`, columns: [col("day", "Day", "DATE"), col("value", "Expected", unit), col("low", "Low", unit), col("high", "High", unit), col("state", "Note")], rows: f.days.map((d) => ({ id: d.day, day: d.day, value: unit === "NUMBER" ? Math.round(d.value) : d.value, low: unit === "NUMBER" ? Math.round(d.low) : d.low, high: unit === "NUMBER" ? Math.round(d.high) : d.high, state: d.closed ? "Usually closed" : "" })) },
      { id: "tests", title: "How past forecasts would have done", empty: "There is not enough history yet.", columns: [col("day", "Day", "DATE"), col("actual", "Really happened", unit), col("forecast", "Forecast", unit)], rows: f.tests.slice(-14).map((t) => ({ id: t.day, ...t })) },
      { id: "dishes", title: "Expected portions by dish", empty: "No dish has enough history yet.", columns: [col("name", "Dish"), count("expected", "Expected portions"), count("recent", "Sold in the last 28 days"), share("wape", "Typical error per day")], rows: view.dishes.filter((d) => d.expected !== null).map((d) => ({ id: d.id, name: d.name, expected: d.expected, recent: d.recent, wape: d.wape })) },
      ...(kitchen ? [{ id: "plan", title: "Ingredients to prepare", note: `${view.plan.without ? `${view.plan.without} expected dishes have no recipe and are not in this list. ` : ""}Usable stock leaves out expired, reserved and safety stock.`, empty: "No ingredients are needed, or there is not enough history yet.", columns: [col("name", "Ingredient"), col("unit", "Unit"), count("required", "Needed"), count("onHand", "On hand"), count("reserved", "Reserved"), count("safety", "Safety stock"), count("usable", "Usable"), count("shortage", "Short"), count("incoming", "On the way"), count("expiring", "Expires before use")], rows: view.plan.rows.map((r): Row => ({ id: r.ingredientId, name: r.name, unit: r.unit, required: r.required, onHand: r.onHand, reserved: r.reserved, safety: r.safety, usable: r.usable, shortage: r.shortage, incoming: r.incoming, expiring: r.expiring })) }] : []),
    ],
    extra: view,
  });
}
