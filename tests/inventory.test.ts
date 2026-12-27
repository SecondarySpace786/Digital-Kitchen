import { test } from "node:test";
import assert from "node:assert/strict";
import { baseUnitFor, toBase } from "@/lib/inventory/units";
import { profit, recipeCost, weightedAverage } from "@/lib/inventory/costing";
import {
  allocate, createsCycle, expiryStatus, nextStep, requirementFor, servings, suggestReorder, targetState,
} from "@/lib/inventory/rules";

const day = (offset: number) => new Date(Date.UTC(2026, 11, 27 + offset));

test("units convert within a measure and through configured packs only", () => {
  assert.equal(toBase(10, "kg", "g"), 10000);
  assert.equal(toBase(2, "L", "ml"), 2000);
  assert.equal(toBase(1, "dozen", "pc"), 12);
  assert.equal(toBase(2, "carton", "pc", [{ unit: "carton", quantity: 24 }]), 48);
  assert.equal(toBase(1, "L", "g", [{ unit: "L", quantity: 920 }]), 920);
  assert.throws(() => toBase(1, "L", "g"));
  assert.equal(baseUnitFor("kg"), "g");
});

test("recipe cost and profit match the Zinger Burger example", () => {
  const cost = recipeCost(
    [
      { quantity: 1, unitCost: 40 },
      { quantity: 200, unitCost: 0.8 },
      { quantity: 1, unitCost: 50 },
      { quantity: 30, unitCost: 1 },
    ],
    { packagingCost: 20 }
  );
  assert.equal(cost, 300);
  assert.deepEqual(profit(650, 300), { grossProfit: 350, margin: 53.85, foodCost: 46.15 });
  assert.deepEqual(profit(0, 300), { grossProfit: -300, margin: null, foodCost: null });
});

test("weighted average ignores stock that is already overdrawn", () => {
  assert.equal(weightedAverage(10000, 0.8, 10000, 1), 0.9);
  assert.equal(weightedAverage(-500, 0.8, 1000, 1), 1);
});

test("stock follows the order and never comes back once cooked", () => {
  assert.equal(targetState("PENDING_APPROVAL", "PENDING", false), "NONE");
  assert.equal(targetState("APPROVED", "PENDING", false), "RESERVED");
  assert.equal(targetState("APPROVED", "PENDING", true), "CONSUMED");
  assert.equal(targetState("PREPARING", "PENDING", false), "RESERVED");
  assert.equal(targetState("PREPARING", "PREPARING", false), "CONSUMED");
  assert.equal(targetState("CANCELLED", "PREPARING", false), "NONE");
  assert.equal(nextStep(undefined, "RESERVED"), "reserve");
  assert.equal(nextStep("RESERVED", "NONE"), "release");
  assert.equal(nextStep("RESERVED", "CONSUMED"), "consume");
  assert.equal(nextStep("CONSUMED", "NONE"), null);
  assert.equal(nextStep("CONSUMED", "CONSUMED"), null);
});

test("requirements cover size, add-ons, combos and preparation waste", () => {
  const recipes = [
    { menuItemId: "pizza", variantName: "", modifierName: "", wastagePercent: 0, lines: [{ ingredientId: "dough", quantity: 150 }] },
    { menuItemId: "pizza", variantName: "Large", modifierName: "", wastagePercent: 10, lines: [{ ingredientId: "dough", quantity: 400 }] },
    { menuItemId: "pizza", variantName: "", modifierName: "Extra Cheese", wastagePercent: 0, lines: [{ ingredientId: "cheese", quantity: 50 }] },
  ];
  const large = requirementFor({ menuItemId: "pizza", quantity: 2, variantName: "Large", modifierNames: ["Extra Cheese"] }, recipes, {});
  assert.deepEqual(Object.fromEntries(large), { dough: 880, cheese: 100 });
  const combo = requirementFor({ comboDealId: "deal", quantity: 2, modifierNames: [] }, recipes, { deal: [{ menuItemId: "pizza", quantity: 3 }] });
  assert.deepEqual(Object.fromEntries(combo), { dough: 900 });
});

test("servings report the limiting ingredient", () => {
  const need = new Map([["chicken", 200], ["bun", 1]]);
  assert.deepEqual(servings(need, new Map([["chicken", 5000], ["bun", 12]])), { count: 12, limitedBy: "bun" });
  assert.equal(servings(new Map(), new Map()), null);
});

test("earliest expiry is used first and expired batches never", () => {
  const batches = [
    { id: "none", remaining: 5, expiresAt: null, receivedAt: day(-9) },
    { id: "late", remaining: 5, expiresAt: day(9), receivedAt: day(-8) },
    { id: "soon", remaining: 5, expiresAt: day(0), receivedAt: day(-1) },
    { id: "gone", remaining: 5, expiresAt: day(-1), receivedAt: day(-20) },
  ];
  assert.deepEqual(allocate(batches, 12, day(0)), { picks: [{ id: "soon", quantity: 5 }, { id: "late", quantity: 5 }, { id: "none", quantity: 2 }], shortage: 0 });
  assert.equal(allocate(batches, 20, day(0)).shortage, 5);
  assert.equal(expiryStatus(day(-1), day(0), 7), "EXPIRED");
  assert.equal(expiryStatus(day(0), day(0), 7), "TODAY");
  assert.equal(expiryStatus(day(3), day(0), 7), "SOON");
  assert.equal(expiryStatus(day(30), day(0), 7), "FRESH");
});

test("preparations cannot feed themselves", () => {
  const graph = new Map([["sauce", ["base"]], ["base", ["tomato"]]]);
  assert.equal(createsCycle("base", ["sauce"], graph), true);
  assert.equal(createsCycle("glaze", ["sauce"], graph), false);
  assert.equal(createsCycle("sauce", ["sauce"], graph), true);
});

test("reorder suggestion covers usage and lead time, or says data is missing", () => {
  const base = { available: 4000, minimum: 2000, reorderLevel: 0, maximum: 0, reorderQuantity: 0, pending: 0, leadTimeDays: 2 };
  assert.equal(suggestReorder({ ...base, available: 9000, dailyUsage: 100 }), null);
  assert.deepEqual(suggestReorder({ ...base, dailyUsage: 2000 }), { quantity: 14000, daysLeft: 2, estimated: true });
  assert.deepEqual(suggestReorder({ ...base, available: 1000, dailyUsage: 0 }), { quantity: 3000, daysLeft: null, estimated: false });
  assert.equal(suggestReorder({ ...base, available: 1000, dailyUsage: 0, pending: 5000 }), null);
});
