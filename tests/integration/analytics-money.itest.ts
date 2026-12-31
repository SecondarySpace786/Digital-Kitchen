import "./env";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { profitOf, reconcile } from "@/services/analytics/books.service";
import { dishProfits } from "@/services/analytics/dishes.service";
import { salesRows } from "@/services/analytics/facts.service";
import { windowOf } from "@/services/analytics/context";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { profitAndLoss } from "@/lib/finance/statements";
import { analyticsWorld, at, removeAnalyticsWorlds, ZONE, type AnalyticsWorld } from "./analytics-world";

const worlds: string[] = [];
const world = async (tag: string, options = {}) => { const w = await analyticsWorld(tag, options); worlds.push(w.restaurantId); return w; };
after(async () => { await removeAnalyticsWorlds(worlds); await prisma.$disconnect(); });

const MAY = windowOf("custom", ZONE, { from: "2026-05-01", to: "2026-05-31" });
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.005, `${actual} is not ${expected}`);

/** Gross 100,000; discounts 5,000; refunds 2,000; ingredients 40,000; expenses 20,000. */
async function specMonth(w: AnalyticsWorld) {
  const karahi = await w.dish("Karahi", 1000);
  await w.sell({ lines: [{ dish: karahi, quantity: 60, price: 1000, cost: 24_000 }], at: at("2026-05-03"), discount: 5000, tax: 2750, tip: 300 });
  await w.sell({ lines: [{ dish: karahi, quantity: 30, price: 1000, cost: 12_000 }], at: at("2026-05-10", 20), type: "DINE_IN", tax: 1500, method: "CARD" });
  await w.sell({ lines: [{ dish: karahi, quantity: 8, price: 1000, cost: 3200 }], at: at("2026-05-31", 23, 59), type: "DELIVERY" });
  const refunded = await w.sell({ lines: [{ dish: karahi, quantity: 2, price: 1000, cost: 800 }], at: at("2026-05-20"), tax: 100 });
  await w.refund(refunded.payments[0].id, at("2026-05-21"));
  await w.expense("Rent", "6000", 15_000, at("2026-05-01"));
  await w.expense("Electricity", "6010", 5000, at("2026-05-05"));
  // None of these may change the figures.
  await w.sell({ lines: [{ dish: karahi, quantity: 5, price: 1000 }], at: at("2026-05-12"), status: "CANCELLED", unpaid: true });
  await w.sell({ lines: [{ dish: karahi, quantity: 4, price: 1000 }], at: at("2026-05-13"), status: "PREPARING" });
  await w.expense("Not approved yet", "6999", 7000, at("2026-05-06"), "PENDING_APPROVAL");
  await w.expense("Rejected", "6999", 9000, at("2026-05-06"), "REJECTED");
  await w.move("PURCHASE", 50_000, 50_000, at("2026-05-02"));
  await w.sell({ lines: [{ dish: karahi, quantity: 1, price: 1000 }], at: at("2026-06-01", 0, 1) });
  return karahi;
}

for (const books of [false, true]) {
  test(`the reference month adds up ${books ? "from the finance ledger" : "without the finance module"}`, async () => {
    const w = await world(books ? "books" : "plain", { books });
    const karahi = await specMonth(w);
    const { pnl, gaps, opened } = await profitOf(w.restaurantId, MAY, ZONE);
    assert.equal(opened, books);
    assert.deepEqual(
      [pnl.grossSales, pnl.discounts, pnl.salesReturns, pnl.netSales, pnl.cogs, pnl.grossProfit, pnl.operatingExpenses, pnl.operatingProfit, pnl.grossMargin],
      [100_000, 5000, 2000, 93_000, 40_000, 53_000, 20_000, 33_000, 56.99],
    );
    assert.deepEqual(gaps.map((g) => g.key), ["NO_WAGES", "PENDING"]);

    const rows = await salesRows(w.restaurantId, MAY, ZONE);
    near(rows.reduce((s, r) => s + r.net, 0), 93_000);
    assert.equal(rows.reduce((s, r) => s + r.orders, 0), 4);

    const dishes = await dishProfits(w.restaurantId, MAY);
    const dish = dishes.find((d) => d.id === karahi)!;
    assert.deepEqual([dish.quantity, dish.gross, dish.discount, dish.refund, dish.net, dish.ingredients, dish.contribution, dish.cost], [100, 100_000, 5000, 2000, 93_000, 40_000, 53_000, "ACTUAL"]);

    const { checks } = await reconcile(w.restaurantId, MAY, ZONE);
    assert.deepEqual(checks.filter((c) => !c.ok), []);
    assert.equal(checks.length, books ? 11 : 5);
  });
}

test("books opened halfway use the records before that day and the ledger after it", async () => {
  const w = await world("half", { books: true, startDate: at("2026-05-15", 0) });
  await specMonth(w);
  const { pnl, booksFrom } = await profitOf(w.restaurantId, MAY, ZONE);
  assert.deepEqual([pnl.netSales, pnl.cogs, pnl.operatingProfit], [93_000, 40_000, 33_000]);
  assert.deepEqual(booksFrom, at("2026-05-15", 0));
});

test("money paid in advance and given back is not a sales return, and a later cancellation is not counted twice", async () => {
  const w = await world("advance", { books: true });
  const dish = await w.dish("Biryani", 500);
  const kept = await w.sell({ lines: [{ dish, quantity: 2, price: 500 }], at: at("2026-05-04") });
  const early = await w.sell({ lines: [{ dish, quantity: 4, price: 500 }], at: at("2026-05-05"), status: "PREPARING" });
  await w.refund(early.payments[0].id, at("2026-05-05", 14));
  await prisma.order.update({ where: { id: early.id }, data: { status: "CANCELLED" } });
  const late = await w.sell({ lines: [{ dish, quantity: 6, price: 500 }], at: at("2026-05-06") });
  await w.refund(late.payments[0].id, at("2026-05-06", 15));
  await syncLedger(w.restaurantId);
  assert.equal(profitAndLoss(await balances(w.restaurantId, {})).netSales, 1000);
  await prisma.order.update({ where: { id: late.id }, data: { status: "CANCELLED" } });
  await syncLedger(w.restaurantId);
  await syncLedger(w.restaurantId);
  const all = await balances(w.restaurantId, {});
  assert.equal(profitAndLoss(all).netSales, 1000);
  assert.equal(profitAndLoss(all).salesReturns, 0);
  const receivable = all.find((b) => b.code === "1200")!;
  assert.equal(receivable.debit - receivable.credit, 0);
  const rows = await salesRows(w.restaurantId, MAY, ZONE);
  near(rows.reduce((s, r) => s + r.net, 0), 1000);
  assert.ok(kept);
});

test("discounts and refunds are shared over the dishes of their order, and a combo is one sale", async () => {
  const w = await world("shares");
  const [burger, fries] = [await w.dish("Burger", 700), await w.dish("Fries", 300)];
  const combo = (await prisma.comboDeal.create({ data: { restaurantId: w.restaurantId, name: "Meal", comboPrice: 950, originalPrice: 1100, items: { create: [{ menuItemId: burger, quantity: 1 }, { menuItemId: fries, quantity: 1 }] } } })).id;
  await w.sell({ lines: [{ dish: burger, price: 700, cost: 300 }, { dish: fries, price: 300, cost: 60 }], at: at("2026-05-07"), discount: 100 });
  await w.sell({ lines: [{ dish: combo, combo: true, price: 950, cost: 450 }], at: at("2026-05-08") });
  const rows = await dishProfits(w.restaurantId, MAY);
  const of = (id: string) => { const d = rows.find((r) => r.id === id)!; return [d.quantity, d.discount, d.net, d.contribution]; };
  assert.deepEqual(of(burger), [1, 70, 630, 330]);
  assert.deepEqual(of(fries), [1, 30, 270, 210]);
  assert.deepEqual(of(combo), [1, 0, 950, 500]);
});
