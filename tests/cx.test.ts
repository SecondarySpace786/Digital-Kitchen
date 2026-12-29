import test from "node:test";
import assert from "node:assert/strict";
import { detectAllergenConflicts, dishMatchesDietary } from "../lib/cx/allergens";
import { buildDishRecommendations } from "../lib/cx/recommendations";
import { calculateSplitBill, distributeEqualShares } from "../lib/cx/split-bill";
import { CX_TRANSLATIONS, getCxDirection } from "../lib/cx/i18n";

test("detectAllergenConflicts matches case-insensitively and catches substrings", () => {
  assert.deepEqual(
    detectAllergenConflicts(["Milk", "Tree Nuts", "Wheat"], ["dairy", "peanut", "milk"]),
    ["Milk"]
  );
  assert.deepEqual(
    detectAllergenConflicts(["Wheat", "Sesame"], ["sesame"]),
    ["Sesame"]
  );
  assert.deepEqual(detectAllergenConflicts([], ["Milk"]), []);
});

test("dishMatchesDietary filters vegetarian, vegan and gluten-free accurately", () => {
  assert.equal(
    dishMatchesDietary({ isVegetarian: false, isVegan: true, isGlutenFree: true }, {
      allergens: [],
      vegetarianOnly: true,
      veganOnly: false,
      glutenFreeOnly: true,
    }),
    true
  );
  assert.equal(
    dishMatchesDietary({ isVegetarian: true, isVegan: false, isGlutenFree: false }, {
      allergens: [],
      vegetarianOnly: false,
      veganOnly: true,
      glutenFreeOnly: false,
    }),
    false
  );
});

test("buildDishRecommendations excludes cart items and allergen conflicts", () => {
  const dishes = [
    { id: "1", name: "Beef Burger", categoryName: "Burgers", basePrice: 650, todayOrdersCount: 20 },
    { id: "2", name: "Loaded Fries", categoryName: "Sides", basePrice: 350, todayOrdersCount: 15 },
    { id: "3", name: "Mint Margarita", categoryName: "Cold Drinks", basePrice: 280, todayOrdersCount: 25 },
    { id: "4", name: "Peanut Shake", categoryName: "Cold Drinks", basePrice: 400, allergens: ["Peanuts"], todayOrdersCount: 30 },
    { id: "5", name: "Lava Cake", categoryName: "Desserts", basePrice: 550, isFeatured: true, todayOrdersCount: 10 },
  ];

  const groups = buildDishRecommendations(dishes, ["1"], {
    prefs: { allergens: ["Peanuts"], vegetarianOnly: false, veganOnly: false, glutenFreeOnly: false },
  });

  const allIds = groups.flatMap((g) => g.items.map((i) => i.id));
  assert.equal(allIds.includes("1"), false, "Should not recommend item already in cart");
  assert.equal(allIds.includes("4"), false, "Should exclude allergen-conflicting dish");
  assert.equal(allIds.includes("2"), true);
  assert.equal(allIds.includes("3"), true);
  assert.equal(allIds.includes("5"), true);
});

test("calculateSplitBill handles all modes and prevents overpayment", () => {
  const items = [
    { id: "a", label: "Burger", amount: 650, guestName: "Abdul", isMine: true },
    { id: "b", label: "Pizza", amount: 1200, guestName: "Bilal", isMine: false },
    { id: "c", label: "Pasta", amount: 850, guestName: "Ahmed", isMine: false },
    { id: "d", label: "Drinks", amount: 300, guestName: "Abdul", isMine: true, isShared: true },
  ];

  const full = calculateSplitBill({
    mode: "FULL",
    items,
    billSubtotal: 3000,
    billTax: 300,
    billServiceCharge: 150,
    billDiscount: 0,
    paidAmount: 450,
    splitWays: 1,
    tipPercent: 10,
  });
  assert.equal(full.remainingBill, 3000);
  assert.equal(full.basePayable, 3000);
  assert.equal(full.tipAmount, 300);
  assert.equal(full.finalPayable, 3300);

  const shared = calculateSplitBill({
    mode: "SPLIT_SHARED",
    items,
    billSubtotal: 3000,
    billTax: 0,
    billServiceCharge: 0,
    billDiscount: 0,
    paidAmount: 0,
    splitWays: 3,
  });
  // Abdul's own burger (650) + 1/3 of shared drinks (100) = 750
  assert.equal(shared.basePayable, 750);

  const capped = calculateSplitBill({
    mode: "CUSTOM",
    items,
    billSubtotal: 1000,
    billTax: 0,
    billServiceCharge: 0,
    billDiscount: 0,
    paidAmount: 600,
    splitWays: 1,
    customAmount: 900,
  });
  assert.equal(capped.basePayable, 400);
  assert.equal(capped.warnings.length > 0, true);
});

test("distributeEqualShares sums exactly to original total", () => {
  const shares = distributeEqualShares(100, 3);
  assert.deepEqual(shares, [33.34, 33.33, 33.33]);
  const sum = Math.round(shares.reduce((s, x) => s + x, 0) * 100) / 100;
  assert.equal(sum, 100);
});

test("i18n dictionaries contain matching keys and Urdu is RTL", () => {
  const enKeys = Object.keys(CX_TRANSLATIONS.en).sort();
  assert.deepEqual(Object.keys(CX_TRANSLATIONS.roman).sort(), enKeys);
  assert.deepEqual(Object.keys(CX_TRANSLATIONS.ur).sort(), enKeys);
  assert.equal(getCxDirection("en"), "ltr");
  assert.equal(getCxDirection("roman"), "ltr");
  assert.equal(getCxDirection("ur"), "rtl");
});
