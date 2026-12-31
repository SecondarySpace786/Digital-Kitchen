import { clamp } from "./sums";

/** A figure scores 0 at `bad` and 100 at `good`, and in proportion between them. */
export interface Scale { bad: number; good: number }

export const HEALTH_PARTS = {
  sales: { label: "Sales", weight: 20, measure: "Change of net sales against the period before", unit: "%", scale: { bad: -30, good: 10 } },
  profit: { label: "Profitability", weight: 25, measure: "Operating profit as a share of net sales", unit: "%", scale: { bad: -5, good: 20 } },
  guests: { label: "Guest satisfaction", weight: 15, measure: "Average guest rating", unit: "/5", scale: { bad: 2.5, good: 4.6 } },
  stock: { label: "Inventory", weight: 15, measure: "Wastage as a share of ingredients used", unit: "%", scale: { bad: 12, good: 2 } },
  team: { label: "Team", weight: 10, measure: "Approved wages as a share of net sales", unit: "%", scale: { bad: 45, good: 25 } },
  kitchen: { label: "Kitchen", weight: 10, measure: "Orders ready within the time promised by the dish", unit: "%", scale: { bad: 40, good: 90 } },
  delivery: { label: "Delivery", weight: 5, measure: "Deliveries that arrived in time", unit: "%", scale: { bad: 50, good: 95 } },
} as const;
export type HealthKey = keyof typeof HEALTH_PARTS;
export const HEALTH_KEYS = Object.keys(HEALTH_PARTS) as HealthKey[];

export interface HealthInput { value: number | null; /** False when the restaurant does not use this part at all. */ applies: boolean; note?: string }
export type HealthRules = Record<HealthKey, { weight: number } & Scale>;
export const HEALTH_RULES = Object.fromEntries(HEALTH_KEYS.map((k) => [k, { weight: HEALTH_PARTS[k].weight, ...HEALTH_PARTS[k].scale }])) as HealthRules;

export const scoreOf = (value: number, { bad, good }: Scale) => (good === bad ? 0 : Math.round(clamp(((value - bad) / (good - bad)) * 100, 0, 100)));

/** Below this share of the weights, a score would say more about missing data than about the business. */
export const MIN_COVERAGE = 50;

export function healthScore(inputs: Record<HealthKey, HealthInput>, rules: HealthRules = HEALTH_RULES) {
  const parts = HEALTH_KEYS.map((key) => {
    const { value, applies, note } = inputs[key];
    const rule = rules[key];
    return { key, label: HEALTH_PARTS[key].label, measure: HEALTH_PARTS[key].measure, unit: HEALTH_PARTS[key].unit, weight: rule.weight, bad: rule.bad, good: rule.good, value, applies: applies && rule.weight > 0, note: note ?? null, score: applies && value !== null ? scoreOf(value, rule) : null };
  });
  const applicable = parts.filter((p) => p.applies);
  const known = applicable.filter((p) => p.score !== null);
  const weightOf = (list: typeof parts) => list.reduce((sum, p) => sum + p.weight, 0);
  const coverage = weightOf(applicable) ? Math.round((weightOf(known) / weightOf(applicable)) * 100) : 0;
  const enough = coverage >= MIN_COVERAGE;
  const score = enough ? Math.round(known.reduce((sum, p) => sum + p.score! * p.weight, 0) / weightOf(known)) : null;
  return {
    score, coverage, state: !enough ? ("NOT_ENOUGH" as const) : coverage < 100 ? ("PROVISIONAL" as const) : ("COMPLETE" as const),
    parts: parts.map((p) => ({ ...p, share: p.applies && p.score !== null && weightOf(known) ? Math.round((p.weight / weightOf(known)) * 1000) / 10 : 0 })),
  };
}
export type HealthScore = ReturnType<typeof healthScore>;
