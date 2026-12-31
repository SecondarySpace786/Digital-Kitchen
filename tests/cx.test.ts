import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectAllergenConflicts, dishMatchesDietary, EMPTY_DIETARY_PREFERENCES } from "@/lib/cx/allergens";
import { addEntry, describeEntry, makeEntry, setQuantity, type CartMenu } from "@/lib/cx/cart";
import { allText, directionOf, translator } from "@/lib/cx/i18n";
import { filterMenu, NO_FILTER, type FilterableDish } from "@/lib/cx/menu-filter";
import { buildDishRecommendations } from "@/lib/cx/recommendations";
import { canMoveRequest } from "@/lib/cx/service-requests";
import { equalShares, participantTotals, quoteSplit, type BillOrder, type SplitRequest } from "@/lib/cx/split-bill";

const dish = (id: string, fields: Partial<FilterableDish> = {}): FilterableDish => ({
  id, name: id, categoryId: "main", categoryName: "Main", description: null, ingredients: [], basePrice: 500, spiceLevel: "NONE", prepTimeMinutes: 10, variants: [],
  isAvailable: true, isFeatured: false, soldRecently: 0, orderedWith: [], allergens: [], isVegetarian: false, isVegan: false, isGlutenFree: false, ...fields,
});

describe("split bill", () => {
  const people = ["abdul", "bilal", "ahmed"];
  const line = (id: string, price: number, participantId: string | null, isShared = false) => ({ id, price, participantId, isShared, sharedWith: [] });
  const table = (total = 3000, payments: BillOrder["payments"] = []): BillOrder => ({
    id: "o1", total, payments,
    lines: [line("burger", 650, "abdul"), line("pizza", 1200, "bilal"), line("pasta", 850, "ahmed"), line("drinks", 300, "abdul", true)],
  });
  const owes = (order: BillOrder, request: SplitRequest) => quoteSplit([order], people, request).reduce((sum, s) => sum + s.cents, 0);

  it("gives Abdul 750, Bilal 1300 and Ahmed 950 for their own dishes and shared drinks", () => {
    assert.deepEqual(people.map((participantId) => owes(table(), { mode: "SPLIT_SHARED", participantId })), [75_000, 130_000, 95_000]);
    assert.deepEqual([...participantTotals([table()], people).totals.values()], [75_000, 130_000, 95_000]);
  });
  it("spreads tax, service and discounts without losing a paisa", () => {
    for (const total of [3225.13, 2999.99, 1000.01]) {
      const parts = people.map((participantId) => owes(table(total), { mode: "SPLIT_SHARED", participantId }));
      assert.equal(parts.reduce((a, b) => a + b, 0), Math.round(total * 100));
    }
  });
  it("divides equally to the last paisa", () => {
    assert.deepEqual(equalShares(10_000, 3), [3334, 3333, 3333]);
  });
  it("never asks for more than is unpaid", () => {
    const paid = table(3000, [{ cents: 280_000, items: [], participantId: null, mode: "CUSTOM", ways: null }] as BillOrder["payments"]);
    assert.equal(owes(paid, { mode: "CUSTOM", amount: 900 }), 20_000);
    assert.equal(owes(paid, { mode: "FULL" }), 20_000);
    assert.equal(owes(paid, { mode: "SPLIT_SHARED", participantId: "bilal" }), 20_000);
  });
  it("asks nothing from someone who already paid their part", () => {
    const paid = table(3000, [{ cents: 75_000, participantId: "abdul", mode: "SPLIT_SHARED", ways: null, items: [{ orderItemId: "burger", cents: 65_000 }, { orderItemId: "drinks", cents: 10_000 }] }] as BillOrder["payments"]);
    assert.equal(owes(paid, { mode: "SPLIT_SHARED", participantId: "abdul" }), 0);
    assert.equal(owes(paid, { mode: "SPLIT_SHARED", participantId: "bilal" }), 130_000);
  });
});

describe("cart", () => {
  const menu: CartMenu = {
    items: [{ id: "burger", name: "Burger", basePrice: 650, isAvailable: true, variants: [{ id: "l", name: "Large", priceDelta: 150, isDefault: false }], modifiers: [] }],
    combos: [{ id: "deal", name: "Deal", comboPrice: 999, isAvailable: false }],
  };
  const burger = makeEntry({ menuItemId: "burger", quantity: 1, variantId: "l", modifierIds: [], notes: "" });

  it("joins equal choices, keeps different notes apart and removes at zero", () => {
    const cart = addEntry(addEntry([burger], burger), makeEntry({ ...burger, notes: "No onions" }));
    assert.deepEqual(cart.map((e) => e.quantity), [2, 1]);
    assert.equal(setQuantity(cart, burger.key, 0).length, 1);
  });
  it("prices from the current menu and flags what cannot be ordered", () => {
    assert.equal(describeEntry(burger, menu)?.unitPrice, 800);
    assert.equal(describeEntry(makeEntry({ comboDealId: "deal", quantity: 1, modifierIds: [], notes: "" }), menu)?.available, false);
    assert.equal(describeEntry(makeEntry({ ...burger, menuItemId: "gone" }), menu), null);
  });
});

describe("menu", () => {
  const diet = { ...EMPTY_DIETARY_PREFERENCES, allergens: ["Peanuts"] };
  const menu = [
    dish("Beef Burger", { soldRecently: 20, orderedWith: ["Loaded Fries"] }), dish("Loaded Fries", { categoryName: "Sides", soldRecently: 15 }),
    dish("Mint Margarita", { categoryName: "Cold Drinks", soldRecently: 25, basePrice: 280 }), dish("Peanut Shake", { categoryName: "Cold Drinks", allergens: ["Peanuts"], soldRecently: 30 }),
    dish("Lava Cake", { categoryName: "Desserts", isFeatured: true }), dish("Sold Out Soup", { isAvailable: false, soldRecently: 99 }),
  ];

  it("recommends from sales, never sold-out, unsafe, chosen or repeated dishes", () => {
    const groups = buildDishRecommendations(menu, ["Beef Burger"], { prefs: diet });
    const ids = groups.flatMap((g) => g.items.map((i) => i.id));
    assert.equal(groups[0].key, "together");
    assert.deepEqual([...ids].sort(), ["Lava Cake", "Loaded Fries", "Mint Margarita"]);
  });
  it("searches every word, sorts by price and lists sold-out dishes last", () => {
    assert.deepEqual(filterMenu(menu, { ...NO_FILTER, search: "mint cold" }, EMPTY_DIETARY_PREFERENCES, []).map((d) => d.id), ["Mint Margarita"]);
    const sorted = filterMenu(menu, { ...NO_FILTER, sort: "low" }, EMPTY_DIETARY_PREFERENCES, []);
    assert.equal(sorted[0].id, "Mint Margarita");
    assert.equal(sorted.at(-1)!.id, "Sold Out Soup");
  });
  it("finds allergens whatever the capitals, and treats vegan as vegetarian", () => {
    assert.deepEqual(detectAllergenConflicts(["Milk", "Wheat"], ["milk"]), ["Milk"]);
    assert.ok(dishMatchesDietary({ isVegetarian: false, isVegan: true, isGlutenFree: false }, { ...EMPTY_DIETARY_PREFERENCES, vegetarianOnly: true }));
  });
});

describe("languages", () => {
  it("has every text in English, Urdu and Roman Urdu with the same placeholders", () => {
    const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
    for (const [key, entry] of allText()) {
      const texts = Object.values(entry) as string[];
      assert.equal(texts.length, 3, key);
      for (const text of texts) {
        assert.ok(text.trim(), key);
        assert.equal(holes(text), holes(texts[0]), key);
      }
    }
  });
  it("writes only Urdu from right to left", () => {
    assert.deepEqual([directionOf("en"), directionOf("ur"), directionOf("roman")], ["ltr", "rtl", "ltr"]);
    assert.notEqual(translator("ur")(allText()[0][0] as never), "");
    assert.equal(translator("ur"), translator("ur"), "a new function each time would reload the page data endlessly");
  });
});

describe("service requests", () => {
  it("only move forward, and can be cancelled until finished", () => {
    assert.ok(canMoveRequest("REQUESTED", "ON_THE_WAY") && canMoveRequest("ACKNOWLEDGED", "CANCELLED"));
    assert.ok(!canMoveRequest("ON_THE_WAY", "ACKNOWLEDGED") && !canMoveRequest("COMPLETED", "CANCELLED"));
  });
});
