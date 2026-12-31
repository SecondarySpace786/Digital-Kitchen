import { percent, roundMoney } from "@/lib/finance/money";

/** What-if sums only. Nothing here can reach a menu price, a recipe or a stock level. */

export interface PriceScenario {
  price: number;
  newPrice: number;
  ingredientCost: number;
  /** Change of ingredient prices, in percent. */
  ingredientChange: number;
  /** Change of the amount used per portion, in percent. */
  recipeChange: number;
  packaging: number;
  newPackaging: number;
  otherCost: number;
  /** Discount given on the new price, in percent. */
  discount: number;
  quantity: number;
  /** Change of demand, in percent. */
  demandChange: number;
}

export const PRICE_DEFAULTS: PriceScenario = { price: 0, newPrice: 0, ingredientCost: 0, ingredientChange: 0, recipeChange: 0, packaging: 0, newPackaging: 0, otherCost: 0, discount: 0, quantity: 100, demandChange: 0 };

const side = (price: number, cost: number, quantity: number) => {
  const contribution = roundMoney(price - cost);
  return { price: roundMoney(price), cost: roundMoney(cost), contribution, margin: percent(contribution, price), quantity, sales: roundMoney(price * quantity), total: roundMoney(contribution * quantity) };
};

export function simulatePrice(s: PriceScenario) {
  const now = side(s.price, s.ingredientCost + s.packaging, s.quantity);
  const ingredients = s.ingredientCost * (1 + s.ingredientChange / 100) * (1 + s.recipeChange / 100);
  const planned = side(s.newPrice * (1 - s.discount / 100), ingredients + s.newPackaging + s.otherCost, Math.max(0, Math.round(s.quantity * (1 + s.demandChange / 100))));
  return {
    now, planned,
    difference: roundMoney(planned.total - now.total),
    /** Portions needed at the new terms to earn what is earned now. Null when no number of sales is enough. */
    quantityToMatch: now.total <= 0 ? 0 : planned.contribution > 0 ? Math.ceil(roundMoney(now.total / planned.contribution)) : null,
  };
}

export interface BreakEvenLine { name: string; price: number; variableCost: number; /** Share of units sold. */ mix: number }
export interface BreakEvenInput { fixedCosts: number; targetProfit: number; days: number; lines: BreakEvenLine[] }
export type BreakEvenProblem = "NO_PRICE" | "NO_MIX" | "NO_CONTRIBUTION" | "NEGATIVE_CONTRIBUTION" | "NO_DAYS";

export const BREAK_EVEN_PROBLEMS: Record<BreakEvenProblem, string> = {
  NO_PRICE: "Enter a selling price above zero.",
  NO_MIX: "Say how much of the sales each product makes up.",
  NO_CONTRIBUTION: "Each sale only covers its own cost, so no number of sales can pay the fixed costs.",
  NEGATIVE_CONTRIBUTION: "Each sale loses money, so selling more makes the loss bigger. Raise the price or lower the cost.",
  NO_DAYS: "Enter at least one working day.",
};

/** Several products are combined by their share of the units sold. */
export function breakEvenPoint(input: BreakEvenInput) {
  const mix = input.lines.reduce((sum, l) => sum + l.mix, 0);
  const weigh = (pick: (l: BreakEvenLine) => number) => (mix > 0 ? input.lines.reduce((sum, l) => sum + pick(l) * l.mix, 0) / mix : 0);
  const price = weigh((l) => l.price);
  const contribution = roundMoney(price - weigh((l) => l.variableCost));
  const problem: BreakEvenProblem | null =
    mix <= 0 ? "NO_MIX" : price <= 0 ? "NO_PRICE" : input.days <= 0 ? "NO_DAYS" : contribution < 0 ? "NEGATIVE_CONTRIBUTION" : contribution === 0 ? "NO_CONTRIBUTION" : null;
  if (problem) return { problem, contribution, margin: percent(contribution, price) } as const;
  const reach = (profit: number) => {
    // Rounded first: 0.1 + 0.2 style residue must not add a whole unit.
    const units = Math.ceil(Number(((input.fixedCosts + profit) / contribution).toFixed(6)));
    return { units, sales: roundMoney(units * price), unitsPerDay: Math.ceil(units / input.days), salesPerDay: roundMoney((units * price) / input.days),
      lines: input.lines.map((l) => ({ name: l.name, units: Math.ceil(Number(((units * l.mix) / mix).toFixed(6))) })) };
  };
  return { problem: null, price: roundMoney(price), contribution, margin: percent(contribution, price), breakEven: reach(0), target: input.targetProfit > 0 ? reach(input.targetProfit) : null } as const;
}

/** Extra cost per portion when one ingredient gets dearer. Amounts and prices are in the ingredient's base unit. */
export function costImpact(line: { amount: number; before: number; after: number; portions: number }) {
  const before = roundMoney(line.amount * line.before);
  const after = roundMoney(line.amount * line.after);
  const extra = roundMoney(line.amount * line.after - line.amount * line.before);
  return { before, after, extra, period: roundMoney(line.amount * (line.after - line.before) * line.portions) };
}
