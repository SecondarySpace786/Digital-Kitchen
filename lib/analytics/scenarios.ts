import { z } from "zod";
import { BREAK_EVEN_PROBLEMS, breakEvenPoint, costImpact, simulatePrice } from "./simulator";
import { col, kpi, money, sheet, type Sheet } from "./sheet";

const amount = z.coerce.number().min(0, "Enter zero or more.").max(1_000_000_000);
const change = z.coerce.number().min(-100, "A fall cannot be more than 100%.").max(10_000);
const name = z.string().trim().max(120);

const price = z.object({ dish: name, price: amount, newPrice: amount, ingredientCost: amount, ingredientChange: change, recipeChange: change, packaging: amount, newPackaging: amount, otherCost: amount, discount: z.coerce.number().min(0).max(100), quantity: amount, demandChange: change });
const breakEven = z.object({ fixedCosts: amount, targetProfit: amount, days: z.coerce.number().int().min(1).max(366), lines: z.array(z.object({ name, price: amount, variableCost: amount, mix: amount })).min(1).max(12) });
const cost = z.object({ ingredientId: z.string().max(40), ingredient: name, unit: z.string().max(20), before: amount, after: amount, lines: z.array(z.object({ dish: name, amount, portions: amount })).max(200) });

/** What a saved scenario may hold, by kind. It is a note for the calculator and never reaches the menu or the stock. */
export const SCENARIOS = { PRICE: price, BREAK_EVEN: breakEven, COST: cost } as const;
export type ScenarioKind = keyof typeof SCENARIOS;
export type ScenarioInput<K extends ScenarioKind> = z.infer<(typeof SCENARIOS)[K]>;
export const SCENARIO_KINDS = Object.keys(SCENARIOS) as [ScenarioKind, ...ScenarioKind[]];

const NOTE = { tone: "info" as const, text: "A calculation with the numbers entered. No price, recipe or stock level was changed." };

/** The scenario as a report, for the PDF. */
export function scenarioSheet(kind: ScenarioKind, raw: unknown): Sheet {
  if (kind === "PRICE") {
    const input = SCENARIOS.PRICE.parse(raw), r = simulatePrice(input);
    const line = (id: string, label: string, now: number, planned: number) => ({ id, name: label, now, planned, difference: Math.round((planned - now) * 100) / 100 });
    return sheet({
      notices: [NOTE], cards: [kpi("difference", "Change in contribution", "MONEY", r.difference, "Planned total less the total today."), kpi("margin", "Margin now", "PERCENT", r.now.margin, "Contribution as a share of the price."), kpi("planned", "Margin planned", "PERCENT", r.planned.margin, "Contribution as a share of the price.")],
      tables: [{ id: "compare", title: input.dish || "Dish", columns: [col("name", "Figure"), col("now", "Now", "NUMBER"), col("planned", "Planned", "NUMBER"), col("difference", "Difference", "NUMBER")], rows: [
        line("price", "Price received", r.now.price, r.planned.price), line("cost", "Cost of a portion", r.now.cost, r.planned.cost), line("contribution", "Contribution of a portion", r.now.contribution, r.planned.contribution), line("margin", "Margin (%)", r.now.margin ?? 0, r.planned.margin ?? 0), line("quantity", "Portions", r.now.quantity, r.planned.quantity), line("sales", "Sales", r.now.sales, r.planned.sales), line("total", "Total contribution", r.now.total, r.planned.total),
      ] }],
    });
  }
  if (kind === "BREAK_EVEN") {
    const input = SCENARIOS.BREAK_EVEN.parse(raw), r = breakEvenPoint(input);
    const products = { id: "lines", title: "Products", columns: [col("name", "Product"), money("price", "Price"), money("cost", "Variable cost"), col("mix", "Share of units", "NUMBER")], rows: input.lines.map((l, i) => ({ id: String(i), name: l.name, price: l.price, cost: l.variableCost, mix: l.mix })) };
    if (r.problem) return sheet({ notices: [NOTE, { tone: "warning", text: BREAK_EVEN_PROBLEMS[r.problem] }], tables: [products] });
    const point = (id: string, label: string, p: typeof r.breakEven) => ({ id, name: label, units: p.units, sales: p.sales, perDay: p.unitsPerDay, salesPerDay: p.salesPerDay });
    return sheet({
      notices: [NOTE], cards: [kpi("fixed", "Fixed costs", "MONEY", input.fixedCosts, "Costs that stay the same however much is sold."), kpi("contribution", "Contribution per unit", "MONEY", r.contribution, "Price less variable cost."), kpi("margin", "Contribution margin", "PERCENT", r.margin, "Contribution as a share of the price.")],
      tables: [{ id: "points", title: `Units and sales needed in ${input.days} days`, columns: [col("name", "Goal"), col("units", "Units", "NUMBER"), money("sales", "Sales"), col("perDay", "Units a day", "NUMBER"), money("salesPerDay", "Sales a day")], rows: [point("even", "Break even", r.breakEven), ...(r.target ? [point("target", `Earn ${input.targetProfit.toLocaleString("en-US")}`, r.target)] : [])] }, products],
    });
  }
  const input = SCENARIOS.COST.parse(raw);
  const rows = input.lines.map((l, i) => { const c = costImpact({ amount: l.amount, before: input.before, after: input.after, portions: l.portions }); return { id: String(i), name: l.dish, amount: l.amount, before: c.before, after: c.after, extra: c.extra, portions: l.portions, period: c.period }; });
  return sheet({
    notices: [NOTE], cards: [kpi("total", "Change of cost in total", "MONEY", Math.round(rows.reduce((s, r) => s + r.period, 0) * 100) / 100, "For the portions entered.")],
    tables: [{ id: "dishes", title: `${input.ingredient}: ${input.before} to ${input.after} per ${input.unit}`, columns: [col("name", "Dish"), col("amount", `Amount (${input.unit})`, "NUMBER"), money("before", "Cost now"), money("after", "Cost then"), money("extra", "Per portion"), col("portions", "Portions", "NUMBER"), money("period", "In total")], rows, total: { period: Math.round(rows.reduce((s, r) => s + r.period, 0) * 100) / 100 } }],
  });
}
