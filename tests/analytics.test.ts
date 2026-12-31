import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateBreakEven,
  calculateIngredientCostImpact,
  calculateSalesAndProfit,
  comparePeriods,
  sanitizeCsvCell,
  simulateDishPrice,
} from "../lib/analytics/metrics";
import { classifyMenuEngineering } from "../lib/analytics/menu-engineering";
import { buildSalesForecast, planIngredientPrep } from "../lib/analytics/forecasting";
import {
  calculateBusinessHealth,
  detectOperationalAnomalies,
  evaluateTarget,
} from "../lib/analytics/health";

test("calculateSalesAndProfit matches exact reconciliation scenario", () => {
  const res = calculateSalesAndProfit({
    grossSales: 100000,
    discounts: 5000,
    refunds: 2000,
    orderCount: 100,
    cogs: 40000,
    operatingExpenses: 20000,
  });
  assert.equal(res.netSales, 93000);
  assert.equal(res.grossProfit, 53000);
  assert.equal(res.operatingProfit, 33000);
  assert.equal(res.averageOrderValue, 930);
  assert.equal(res.costDataComplete, true);

  const cmp = comparePeriods(125000, 100000);
  assert.equal(cmp.difference, 25000);
  assert.equal(cmp.percentChange, 25);

  assert.equal(comparePeriods(5000, 0).percentChange, null);
});

test("calculateBreakEven computes exact units and handles zero contribution", () => {
  const ok = calculateBreakEven({
    monthlyFixedCosts: 300000,
    averageSellingPrice: 1000,
    averageVariableCost: 600,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.breakEvenUnits, 750);
  assert.equal(ok.breakEvenRevenue, 750000);

  const bad = calculateBreakEven({
    monthlyFixedCosts: 100000,
    averageSellingPrice: 500,
    averageVariableCost: 500,
  });
  assert.equal(bad.valid, false);
  assert.equal(bad.breakEvenUnits, null);
});

test("simulateDishPrice and ingredient cost impact match textbook math", () => {
  const sim = simulateDishPrice({
    currentPrice: 1200,
    proposedPrice: 1350,
    currentUnitCost: 550,
    expectedQuantity: 100,
  });
  assert.equal(sim.currentContribution, 650);
  assert.equal(sim.proposedContribution, 800);
  assert.equal(sim.totalDifference, 15000);

  const impact = calculateIngredientCostImpact({
    previousUnitCostPerKg: 700,
    currentUnitCostPerKg: 850,
    gramsPerServing: 150,
    monthlyServings: 1000,
  });
  assert.equal(impact.previousPerServing, 105);
  assert.equal(impact.currentPerServing, 127.5);
  assert.equal(impact.deltaPerServing, 22.5);
  assert.equal(impact.estimatedMonthlyImpact, 22500);
});

test("classifyMenuEngineering identifies STAR, PLOWHORSE, PUZZLE, DOG, and INSUFFICIENT_DATA", () => {
  const res = classifyMenuEngineering(
    [
      { id: "1", name: "Star Burger", categoryName: "Burgers", quantitySold: 100, sellingPrice: 1000, unitCost: 300 },
      { id: "2", name: "Plowhorse Fries", categoryName: "Sides", quantitySold: 100, sellingPrice: 300, unitCost: 200 },
      { id: "3", name: "Puzzle Steak", categoryName: "Grill", quantitySold: 10, sellingPrice: 2000, unitCost: 600 },
      { id: "4", name: "Dog Salad", categoryName: "Sides", quantitySold: 10, sellingPrice: 400, unitCost: 300 },
      { id: "5", name: "New Dish", categoryName: "Specials", quantitySold: 1, sellingPrice: 900, unitCost: null },
    ],
    { minSalesForClassification: 3 }
  );
  const byId = Object.fromEntries(res.items.map((i) => [i.id, i.quadrant]));
  assert.equal(byId["1"], "STAR");
  assert.equal(byId["2"], "PLOWHORSE");
  assert.equal(byId["3"], "PUZZLE");
  assert.equal(byId["4"], "DOG");
  assert.equal(byId["5"], "INSUFFICIENT_DATA");
});

test("buildSalesForecast refuses insufficient data and forecasts 7 days when enough history exists", () => {
  assert.equal(buildSalesForecast([{ date: "2026-12-01", orders: 10, revenue: 10000 }]).sufficientData, false);

  const history = Array.from({ length: 14 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, "0")}`,
    orders: 100,
    revenue: 100000,
  }));
  const fc = buildSalesForecast(history, { fromDate: new Date("2026-12-15T00:00:00Z") });
  assert.equal(fc.sufficientData, true);
  assert.equal(fc.next7Days.length, 7);
  assert.equal(fc.tomorrow?.predictedOrders, 100);
  assert.equal(fc.backtestMaeRevenue, 0);

  const prep = planIngredientPrep({ expectedDishes: 100, amountPerDish: 0.15, availableStock: 9, unitLabel: "kg" });
  assert.equal(prep.required, 15);
  assert.equal(prep.shortage, 6);
});

test("health score reweights missing dimensions, targets track progress, CSV cells are safe", () => {
  const health = calculateBusinessHealth([
    { key: "sales", label: "Sales", weight: 50, score: 80, detail: "Strong" },
    { key: "delivery", label: "Delivery", weight: 50, score: null, detail: "Not enabled" },
  ]);
  assert.equal(health.overallScore, 80);
  assert.equal(health.provisional, true);
  assert.equal(health.dataCoveragePercent, 50);

  const t = evaluateTarget(
    { id: "t1", name: "Monthly Sales", metric: "NET_SALES", targetValue: 2000000, direction: "HIGHER_IS_BETTER", startDate: "2026-12-01", endDate: "2026-12-31" },
    1450000,
    10
  );
  assert.equal(t.progressPercent, 72.5);
  assert.equal(t.remainingAmount, 550000);
  assert.equal(t.status, "ON_TRACK");

  const anomalies = detectOperationalAnomalies({
    refundRatePercent: 8,
    discountRatePercent: 10,
    cancellationRatePercent: 2,
    salesChangePercent: -25,
    pendingComplaints: 6,
  });
  assert.equal(anomalies.length, 3);
  assert.equal(sanitizeCsvCell("=SUM(A1:A2)"), "\"'=SUM(A1:A2)\"");
});
