import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextStates, RULE_KEYS, RULES, type RuleSettings } from "@/lib/analytics/alerts";
import { bucketOf, timeline } from "@/lib/analytics/buckets";
import { detect, type AlertFacts, type DayFacts } from "@/lib/analytics/detect";
import { forecastDays, preparationPlan } from "@/lib/analytics/forecast";
import { growth, tone } from "@/lib/analytics/growth";
import { buildHeatmap, openHours } from "@/lib/analytics/heatmap";
import { HEALTH_KEYS, HEALTH_RULES, healthScore, type HealthInput, type HealthKey } from "@/lib/analytics/health";
import { engineerMenu, MENU_RULES, type MenuDish } from "@/lib/analytics/menu-engineering";
import { DEFAULT_SETTINGS, settingsInput, settingsSchema } from "@/lib/analytics/settings";
import { breakEvenPoint, costImpact, PRICE_DEFAULTS, simulatePrice } from "@/lib/analytics/simulator";
import { judgeTarget, monthOf } from "@/lib/analytics/targets";
import { percent } from "@/lib/finance/money";
import { addDays } from "@/lib/finance/period";
import { weekdayOf } from "@/lib/analytics/sums";

describe("growth", () => {
  it("compares 125,000 with 100,000", () => assert.deepEqual(growth(125_000, 100_000), { value: 125_000, previous: 100_000, difference: 25_000, change: 25 }));
  it("has no percentage from zero and keeps the sign after a loss", () => {
    assert.equal(growth(5000, 0).change, null);
    assert.equal(growth(100, -100).change, 200);
  });
  it("treats a rise in costs as bad", () => {
    assert.equal(tone(10), "good");
    assert.equal(tone(10, true), "bad");
    assert.equal(tone(null), "flat");
  });
});

describe("price simulator", () => {
  const scenario = { ...PRICE_DEFAULTS, price: 1200, newPrice: 1350, ingredientCost: 550 };
  it("matches the worked example", () => {
    const r = simulatePrice(scenario);
    assert.deepEqual([r.now.contribution, r.planned.contribution], [650, 800]);
    assert.deepEqual([r.now.margin, r.planned.margin], [54.17, 59.26]);
    assert.deepEqual([r.now.total, r.planned.total, r.difference], [65_000, 80_000, 15_000]);
  });
  it("shows that fewer sales can undo a higher price", () => {
    const r = simulatePrice({ ...scenario, demandChange: -25 });
    assert.deepEqual([r.planned.quantity, r.planned.total, r.difference], [75, 60_000, -5000]);
    assert.equal(r.quantityToMatch, 82);
  });
  it("combines ingredient price, recipe, packaging, other cost and discount", () => {
    const r = simulatePrice({ ...scenario, ingredientChange: 10, recipeChange: -20, packaging: 10, newPackaging: 20, otherCost: 5, discount: 10 });
    assert.equal(r.now.cost, 560);
    assert.equal(r.planned.cost, 509);
    assert.equal(r.planned.price, 1215);
  });
  it("never needs a number of sales that cannot exist", () => assert.equal(simulatePrice({ ...scenario, newPrice: 500 }).quantityToMatch, null));
});

describe("ingredient price", () => {
  it("costs 22.50 more for 150 g of chicken at 850 instead of 700 a kilogram", () => {
    assert.deepEqual(costImpact({ amount: 0.15, before: 700, after: 850, portions: 1000 }), { before: 105, after: 127.5, extra: 22.5, period: 22_500 });
  });
});

describe("break-even", () => {
  const line = { name: "Dish", price: 1000, variableCost: 600, mix: 1 };
  const base = { fixedCosts: 300_000, targetProfit: 100_000, days: 30, lines: [line] };
  it("matches the worked example", () => {
    const r = breakEvenPoint(base);
    assert.ok(!r.problem);
    assert.equal(r.contribution, 400);
    assert.deepEqual([r.breakEven.units, r.breakEven.sales, r.breakEven.unitsPerDay], [750, 750_000, 25]);
    assert.deepEqual([r.target?.units, r.target?.sales], [1000, 1_000_000]);
  });
  it("weighs several products by their share of sales", () => {
    const r = breakEvenPoint({ ...base, lines: [{ ...line, mix: 3 }, { name: "Drink", price: 200, variableCost: 100, mix: 1 }] });
    assert.ok(!r.problem);
    assert.equal(r.contribution, 325);
    assert.equal(r.breakEven.units, 924);
  });
  it("explains impossible inputs instead of dividing by zero", () => {
    const problem = (change: Partial<typeof line>, more: Partial<typeof base> = {}) => breakEvenPoint({ ...base, ...more, lines: [{ ...line, ...change }] }).problem;
    assert.equal(problem({ variableCost: 1000 }), "NO_CONTRIBUTION");
    assert.equal(problem({ variableCost: 1200 }), "NEGATIVE_CONTRIBUTION");
    assert.equal(problem({ price: 0 }), "NO_PRICE");
    assert.equal(problem({ mix: 0 }), "NO_MIX");
    assert.equal(problem({}, { days: 0 }), "NO_DAYS");
  });
});

describe("menu engineering", () => {
  const dish = (id: string, quantity: number, price: number, cost: number | null, more: Partial<MenuDish> = {}): MenuDish => ({ id, group: "Mains", quantity, price, cost, daysOnMenu: 100, available: true, ...more });
  const menu = [dish("star", 100, 1000, 400), dish("plow", 100, 500, 400), dish("puzzle", 10, 1000, 300), dish("dog", 10, 400, 300)];
  const place = (rows: ReturnType<typeof engineerMenu>["rows"], id: string) => rows.find((r) => r.id === id)!;
  it("puts dishes in the four groups", () => {
    const { rows } = engineerMenu(menu);
    assert.deepEqual(rows.map((r) => r.quadrant), ["STAR", "PLOWHORSE", "PUZZLE", "DOG"]);
    assert.deepEqual([place(rows, "star").contribution, place(rows, "star").totalContribution, place(rows, "star").margin], [600, 60_000, 60]);
  });
  it("does not judge new, unavailable or uncosted dishes, or let them move the limits", () => {
    const { rows, thresholds } = engineerMenu([...menu, dish("new", 1, 9000, 10, { daysOnMenu: 3 }), dish("off", 900, 9000, 10, { available: false }), dish("bare", 50, 500, null)]);
    assert.deepEqual(["new", "off", "bare"].map((id) => [place(rows, id).quadrant, place(rows, id).reason]), [[null, "NEW"], [null, "UNAVAILABLE"], [null, "NO_COST"]]);
    assert.deepEqual(thresholds, engineerMenu(menu).thresholds);
  });
  it("compares inside a category when asked", () => {
    const drinks = [dish("cola", 300, 150, 50, { group: "Drinks" }), dish("juice", 20, 300, 150, { group: "Drinks" })];
    assert.equal(place(engineerMenu([...menu, ...drinks]).rows, "juice").quadrant, "DOG");
    assert.equal(place(engineerMenu([...menu, ...drinks], { ...MENU_RULES, byCategory: true }).rows, "juice").quadrant, "PUZZLE");
  });
});

describe("targets", () => {
  const month = { startDay: "2026-06-01", endDay: "2026-06-30" };
  it("shows 72.5% and 550,000 left for 1,450,000 of 2,000,000", () => {
    const t = judgeTarget({ metric: "NET_SALES", value: 2_000_000, ...month }, 1_450_000, "2026-06-20");
    assert.deepEqual([t.progress, t.remaining, t.state, t.daysLeft], [72.5, 550_000, "ON_TRACK", 11]);
  });
  it("treats a cost goal as a limit", () => {
    const cost = (actual: number, today = "2026-06-15") => judgeTarget({ metric: "FOOD_COST", value: 35, ...month }, actual, today).state;
    assert.deepEqual([cost(30), cost(40), cost(30, "2026-07-01"), cost(40, "2026-07-01")], ["ON_TRACK", "BEHIND", "REACHED", "OVER"]);
  });
  it("knows goals that have not begun, ended short or have no figures", () => {
    const at = (actual: number | null, today: string) => judgeTarget({ metric: "ORDERS", value: 100, ...month }, actual, today).state;
    assert.deepEqual([at(null, "2026-05-30"), at(null, "2026-06-10"), at(90, "2026-07-02"), at(120, "2026-07-02")], ["NOT_STARTED", "NO_DATA", "MISSED", "REACHED"]);
  });
  it("finds the last day of short months", () => assert.deepEqual([monthOf("2028-02-10").endDay, monthOf("2026-12-31").endDay], ["2028-02-29", "2026-12-31"]));
});

describe("health score", () => {
  const all = (value: Partial<Record<HealthKey, HealthInput>>, fallback: HealthInput) => Object.fromEntries(HEALTH_KEYS.map((k) => [k, value[k] ?? fallback])) as Record<HealthKey, HealthInput>;
  const best = Object.fromEntries(HEALTH_KEYS.map((k) => [k, { value: HEALTH_RULES[k].good, applies: true }])) as Record<HealthKey, HealthInput>;
  it("uses the agreed weights", () => assert.deepEqual(HEALTH_KEYS.map((k) => HEALTH_RULES[k].weight), [20, 25, 15, 15, 10, 10, 5]));
  it("is 100 when everything is good and 75 when profit is at its worst", () => {
    assert.deepEqual([healthScore(best).score, healthScore(best).state], [100, "COMPLETE"]);
    assert.equal(healthScore({ ...best, profit: { value: HEALTH_RULES.profit.bad, applies: true } }).score, 75);
  });
  it("shares out the weight of switched-off delivery and stays complete", () => {
    const r = healthScore({ ...best, delivery: { value: null, applies: false } });
    assert.deepEqual([r.score, r.coverage, r.state], [100, 100, "COMPLETE"]);
  });
  it("is provisional with missing parts and silent with too few", () => {
    assert.equal(healthScore({ ...best, team: { value: null, applies: true } }).state, "PROVISIONAL");
    const thin = healthScore(all({ sales: { value: 10, applies: true } }, { value: null, applies: true }));
    assert.deepEqual([thin.score, thin.state], [null, "NOT_ENOUGH"]);
  });
});

describe("forecast", () => {
  const history = (days: number, value: (weekday: number, i: number) => number) => Array.from({ length: days }, (_, i) => { const day = addDays("2026-03-01", i); return { day, value: value(weekdayOf(day), i) }; });
  it("learns a weekly pattern and tests itself only on later days", () => {
    const f = forecastDays(history(84, (w) => (w === 6 ? 200 : 100)), addDays("2026-03-01", 84), 7);
    assert.ok(f.enough);
    assert.deepEqual(f.days.map((d) => d.value), f.days.map((d) => (weekdayOf(d.day) === 6 ? 200 : 100)));
    assert.equal(f.accuracy.method?.wape, 0);
    assert.ok(f.accuracy.baseline);
  });
  it("refuses with too little history, and needs more of it for a month", () => {
    assert.equal(forecastDays(history(10, () => 50), addDays("2026-03-01", 10), 1).enough, false);
    const some = history(30, () => 50);
    assert.equal(forecastDays(some, addDays("2026-03-01", 30), 7).enough, true);
    assert.equal(forecastDays(some, addDays("2026-03-01", 30), 30).enough, false);
  });
  it("forgets days marked as unusual", () => {
    const odd = history(60, (_, i) => (i === 59 ? 100_000 : 100));
    const f = forecastDays(odd, addDays("2026-03-01", 60), 7, new Set([odd[59].day]));
    assert.ok(f.days.every((d) => d.value === 100));
  });
  it("plans 100 burgers: 15 kg needed, 9 usable, 6 short", () => {
    const [chicken] = preparationPlan([{ ingredientId: "c", name: "Chicken", unit: "kg", perDish: 0.15, dish: "Burger", portions: 100 }], new Map([["c", { onHand: 12, reserved: 2, safety: 1, incoming: 4, expiring: 0 }]]));
    assert.deepEqual([chicken.required, chicken.usable, chicken.shortage, chicken.toOrder], [15, 9, 6, 2]);
  });
});

describe("peak hours", () => {
  it("averages by how often a weekday occurs", () => {
    const map = buildHeatmap([{ weekday: 5, hour: 20, value: 1000 }, { weekday: 6, hour: 13, value: 900 }], { from: "2026-05-01", to: "2026-05-29" }, openHours("09:00", "23:00"));
    assert.equal(map.counts[5], 5);
    assert.equal(map.averages[5][20], 200);
    assert.equal(map.averages[6][13], 225);
    assert.equal(map.busiestDay?.label, "Saturday");
    assert.equal(map.total, 1900);
  });
  it("understands opening hours after midnight", () => {
    const open = openHours("18:00", "02:00");
    assert.ok(open.has(1) && open.has(23) && !open.has(12));
  });
});

describe("time buckets", () => {
  it("keeps the turn of the year apart", () => {
    assert.deepEqual(["month", "quarter", "year"].map((g) => bucketOf("2026-12-31", g as "month") === bucketOf("2027-01-01", g as "month")), [false, false, false]);
  });
  it("fills days without sales with zero", () => {
    const rows = timeline([{ day: "2026-02-28", n: 5 }], { from: "2026-02-27", to: "2026-03-01" }, "day", { n: (r) => r.n });
    assert.deepEqual(rows.map((r) => r.n), [0, 5, 0]);
  });
});

describe("alerts", () => {
  const rules = Object.fromEntries(RULE_KEYS.map((k) => [k, { on: true, limit: RULES[k].limit }])) as RuleSettings;
  const day = (i: number, more: Partial<DayFacts> = {}): DayFacts => ({ day: addDays("2026-04-01", i), orders: 20, net: 10_000, gross: 10_000, discount: 200, refund: 100, placed: 21, cancelled: 1, free: 0, waste: 200, counted: 0, points: 0, ...more });
  const facts = (last: Partial<DayFacts>, count = 60, more: Partial<AlertFacts> = {}): AlertFacts => ({ today: addDays("2026-04-01", count), days: Array.from({ length: count }, (_, i) => day(i, i === count - 1 ? last : {})), check: 1, drawers: [], duplicates: [], riders: [], expenses: { now: 100, before: 100, from: "2026-04-01", to: "2026-04-30" }, ...more });
  const rulesOf = (f: AlertFacts, own = rules) => detect(f, own).map((x) => x.rule);
  it("stays quiet on an ordinary day", () => assert.deepEqual(rulesOf(facts({})), []));
  it("notices each kind of unusual day", () => {
    const seen = (last: Partial<DayFacts>) => rulesOf(facts(last));
    assert.deepEqual(seen({ refund: 5000 }), ["REFUNDS"]);
    assert.deepEqual(seen({ waste: 4000 }), ["WASTAGE"]);
    assert.deepEqual(seen({ discount: 3000 }), ["DISCOUNTS"]);
    assert.deepEqual(seen({ free: 8 }), ["FREE_ITEMS"]);
    assert.deepEqual(seen({ cancelled: 6 }), ["CANCELLATIONS"]);
    assert.deepEqual(seen({ counted: 5000 }), ["STOCK"]);
    assert.deepEqual(seen({ points: 5000 }), ["LOYALTY"]);
    assert.deepEqual(seen({ net: 2000 }), ["SALES_DROP"]);
  });
  it("notices drawers, duplicates, rider cash and rising expenses", () => {
    const more = {
      drawers: [{ id: "d", day: "2026-05-30", cashier: "A", expected: 10_000, counted: 9000, reason: null }],
      duplicates: [{ key: "a:b", day: "2026-05-30", kind: "Expense" as const, label: "Rent", amount: 500, other: "Rent" }],
      riders: [{ id: "r", name: "R", held: 9000, since: "2026-05-20" }], expenses: { now: 200, before: 100, from: "2026-04-01", to: "2026-04-30" },
    };
    assert.deepEqual(new Set(rulesOf(facts({}, 60, more))), new Set(["DRAWER", "DUPLICATES", "RIDER_CASH", "EXPENSES"]));
  });
  it("does not call anything unusual without enough history", () => assert.deepEqual(rulesOf(facts({ refund: 5000, waste: 5000, net: 1 }, 6)), []));
  it("follows the owner's limits and switches", () => {
    assert.deepEqual(rulesOf(facts({ free: 3 }), { ...rules, FREE_ITEMS: { on: true, limit: 2 } }), ["FREE_ITEMS"]);
    assert.deepEqual(rulesOf(facts({ free: 9 }), { ...rules, FREE_ITEMS: { on: false, limit: 2 } }), []);
  });
  it("gives the same finding the same key", () => assert.equal(detect(facts({ free: 8 }), rules)[0].key, detect(facts({ free: 9 }), rules)[0].key));
  it("never blames a person", () => {
    const words = JSON.stringify([RULES, detect(facts({ free: 8, counted: 9000, refund: 9000 }), rules)]);
    assert.doesNotMatch(words, /theft|stole|steal|fraud|guilty/i);
  });
  it("lets a closed alert only be opened again by a person", () => assert.deepEqual(nextStates("RESOLVED"), ["INVESTIGATING"]));
});

describe("settings", () => {
  it("falls back to defaults for damaged parts and keeps the rest", () => {
    const read = settingsSchema.parse({ health: "broken", alerts: { WASTAGE: { on: false, limit: 50 }, DRAWER: "x" }, forecast: { safetyPercent: 10 } });
    assert.deepEqual(read.health, DEFAULT_SETTINGS.health);
    assert.deepEqual([read.alerts.WASTAGE, read.alerts.DRAWER.on, read.forecast.safetyPercent], [{ on: false, limit: 50 }, true, 10]);
  });
  it("refuses weights that do not add up to 100", () => {
    const health = { ...HEALTH_RULES, sales: { ...HEALTH_RULES.sales, weight: 30 } };
    assert.equal(settingsInput.safeParse({ health }).success, false);
    assert.equal(settingsInput.safeParse({ health: HEALTH_RULES }).success, true);
  });
});

it("a share of nothing, or of a total that refunds turned negative, is no figure", () => {
  assert.equal(percent(50, 0), null);
  assert.equal(percent(50, -200), null);
  assert.equal(percent(50, 200), 25);
});

it("a goal is never less than 0% complete, but keeps the true amount left", () => {
  const goal = judgeTarget({ metric: "NET_SALES", value: 1000, startDay: "2026-12-01", endDay: "2026-12-31" }, -200, "2026-12-10");
  assert.equal(goal.progress, 0);
  assert.equal(goal.remaining, 1200);
});
