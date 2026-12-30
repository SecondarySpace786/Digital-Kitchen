import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { expirePoints, lockCustomer, post, reconcile, type Tx } from "@/services/loyalty/ledger.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { claimReward, closeVoucher, expireVouchers } from "@/services/loyalty/voucher.service";
import { cancelOrder, refundPayment } from "@/services/pos/sale.service";
import { loyaltyWorld, one, removeWorlds, type LoyaltyWorld } from "./loyalty-world";

let w: LoyaltyWorld;
const ids: string[] = [];
const run = <T>(work: (tx: Tx) => Promise<T>) => prisma.$transaction(work, { timeout: 20_000, maxWait: 20_000 });
const give = (customerId: string, points: number, extra: Partial<Parameters<typeof post>[1]> = {}) =>
  run((tx) => post(tx, { restaurantId: w.restaurantId, customerId, type: "ADJUSTMENT", points, key: randomUUID(), reason: "Test", ...extra }));
const reward = (points: number, data: object = {}) =>
  prisma.loyaltyReward.create({ data: { restaurantId: w.restaurantId, name: `Reward ${randomUUID().slice(0, 6)}`, type: "FIXED", config: { amount: 100 }, points, ...data } });
const claim = (customerId: string, rewardId: string, requestId = randomUUID()) => run((tx) => claimReward(tx, { restaurantId: w.restaurantId, customerId, rewardId, requestId }));

before(async () => { w = await loyaltyWorld("points"); ids.push(w.restaurantId); });
after(async () => {
  const { mismatches } = await reconcile(w.restaurantId);
  assert.deepEqual(mismatches, [], "every balance must equal its history");
  await removeWorlds(ids);
});

describe("earning", () => {
  for (const [spent, expected] of [[100, 1], [500, 5], [2500, 25], [10_000, 100], [99, 0]] as const) {
    test(`spending ${spent} earns ${expected}`, async () => {
      const person = await w.customer("Spender");
      await w.buy(person, spent);
      assert.equal(await w.points(person), expected);
    });
  }

  test("a level's multiplier: 2,000 at 1.5 gives 30", async () => {
    const level = await prisma.membershipLevel.create({ data: { restaurantId: w.restaurantId, name: "Gold test", rank: 90, multiplier: 1.5, minSpend: 9_999_999, isActive: true } });
    const person = await w.customer("Goldie");
    await w.buy(person, 100);
    await prisma.membership.update({ where: { customerId: person }, data: { levelId: level.id, levelLocked: true, levelUntil: new Date(Date.now() + 86_400_000) } });
    await w.buy(person, 2000);
    assert.equal(await w.points(person), 31);
    await prisma.membership.update({ where: { customerId: person }, data: { levelId: null, levelLocked: false } });
    await prisma.membershipLevel.delete({ where: { id: level.id } });
  });

  test("nothing before the bill is paid and the food served, and nothing twice", async () => {
    const person = await w.customer("Waiting");
    const order = await w.place(person, [one(await w.dish("Slow", 1000))]);
    assert.equal(await w.points(person), 0);
    await w.pay(order.id);
    assert.equal(await w.points(person), 0, "paid, but not finished");
    await w.cook(order.id);
    assert.equal(await w.points(person), 10);
    await Promise.all([1, 2, 3].map(() => run((tx) => syncOrderLoyalty(tx, order.id))));
    assert.equal(await w.points(person), 10);
  });

  test("a shared table: 750, 1,300 and 950 earn 7, 13 and 9", async () => {
    const people = await Promise.all(["Abdul", "Bilal", "Ahmed"].map((n) => w.customer(n)));
    const { restaurantId } = w;
    const table = await prisma.table.create({ data: { restaurantId, number: "G1" } });
    const session = await prisma.diningSession.create({ data: { restaurantId, tableId: table.id } });
    const members = [];
    for (const customerId of people) members.push(await prisma.guestParticipant.create({ data: { restaurantId, sessionId: session.id, tableId: table.id, guestKey: randomUUID(), customerId, name: "Guest", status: "ACTIVE" } }));
    const items = [];
    for (const price of [750, 1300, 950]) items.push(one(await w.dish(`Share ${price}`, price)));
    const order = await w.place(people[0], items);
    await prisma.order.update({ where: { id: order.id }, data: { diningSessionId: session.id } });
    const lines = await prisma.orderItem.findMany({ where: { orderId: order.id } });
    for (const [i, price] of [750, 1300, 950].entries()) {
      await prisma.orderItemShare.create({ data: { restaurantId, orderId: order.id, orderItemId: lines.find((l) => Number(l.unitPrice) === price)!.id, participantId: members[i].id, isShared: false, sharedWith: [] } });
    }
    await w.finish(order.id);
    assert.deepEqual(await Promise.all(people.map(w.points)), [7, 13, 9]);
  });
});

describe("the ledger", () => {
  test("500 + 100 - 200 - 50 + 25 = 375, with every step on record", async () => {
    const person = await w.customer("Ledger");
    await give(person, 500);
    await give(person, 100, { type: "EARNED" });
    await give(person, -200, { type: "REDEEMED" });
    await give(person, -50, { type: "EXPIRED" });
    await give(person, 25, { type: "REFUNDED" });
    assert.equal(await w.points(person), 375);
    const steps = await prisma.loyaltyEntry.findMany({ where: { customerId: person }, orderBy: { createdAt: "asc" } });
    assert.deepEqual(steps.map((s) => [s.balanceBefore, s.balanceAfter]), [[0, 500], [500, 600], [600, 400], [400, 350], [350, 375]]);
  });

  test("two sessions redeem 400 of 500 at once: one succeeds and 100 are left", async () => {
    const person = await w.customer("Twice");
    await give(person, 500);
    const { id } = await reward(400);
    const results = await Promise.allSettled([claim(person, id), claim(person, id)]);
    assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
    assert.equal(await w.points(person), 100);
  });

  test("the same request sent twice claims one reward", async () => {
    const person = await w.customer("Retry");
    await give(person, 500);
    const { id } = await reward(100);
    const requestId = randomUUID();
    const [a, b] = await Promise.all([claim(person, id, requestId), claim(person, id, requestId)]);
    assert.equal(a.id, b.id);
    assert.equal(await w.points(person), 400);
  });

  test("the last reward goes to one of two customers", async () => {
    const people = await Promise.all(["First", "Second"].map((n) => w.customer(n)));
    for (const p of people) await give(p, 50);
    const { id } = await reward(50, { quantity: 1 });
    const results = await Promise.allSettled(people.map((p) => claim(p, id)));
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  });

  test("500 points, a 250 reward: 250 stay, and an unused reward gives its points back", async () => {
    const person = await w.customer("Store");
    await give(person, 500);
    const { id } = await reward(250);
    const voucher = await claim(person, id);
    assert.equal(await w.points(person), 250);
    await run(async (tx) => { await lockCustomer(tx, w.restaurantId, person); return closeVoucher(tx, voucher.id, "CANCELLED", "Returned"); });
    assert.equal(await w.points(person), 500);
    const again = await claim(person, id);
    await prisma.voucher.update({ where: { id: again.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal(await expireVouchers(w.restaurantId), 1);
    assert.equal(await expireVouchers(w.restaurantId), 0);
    assert.equal(await w.points(person), 500);
  });

  test("points expire once, oldest first, and spent points do not expire", async () => {
    const person = await w.customer("Expiring");
    const past = new Date(Date.now() - 1000);
    await give(person, 100, { expiresAt: past });
    await give(person, 50);
    await give(person, -30);
    await Promise.all([expirePoints(w.restaurantId), expirePoints(w.restaurantId)]);
    assert.equal(await w.points(person), 50);
  });

  test("a balance never goes below zero", async () => {
    const person = await w.customer("Empty");
    await give(person, 10);
    await assert.rejects(give(person, -11), /Only 10 points/);
    assert.equal(await w.points(person), 10);
  });
});

describe("undoing an order", () => {
  test("cancelling gives the reward back; paying nothing earns nothing", async () => {
    const person = await w.customer("Cancel");
    await give(person, 500);
    const voucher = await claim(person, (await reward(200)).id);
    const order = await w.place(person, [one(await w.dish("Cancelled", 1000))], { voucherIds: [voucher.id] });
    assert.equal(Number(order.totalAmount), 900);
    assert.equal((await prisma.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).status, "HELD");
    await cancelOrder(w.owner, order.id);
    assert.equal((await prisma.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).status, "ACTIVE");
    assert.equal(await w.points(person), 300);
  });

  test("a full refund takes the points back once", async () => {
    const person = await w.customer("Refund");
    const order = await w.buy(person, 3000);
    assert.equal(await w.points(person), 30);
    await refundPayment(w.owner, order.payments[0].id, "Wrong dish");
    assert.equal(await w.points(person), 0);
    await run((tx) => syncOrderLoyalty(tx, order.id));
    assert.equal(await w.points(person), 0);
  });

  test("a partial refund keeps the points for what was kept", async () => {
    const person = await w.customer("Partial");
    const order = await w.buy(person, 2000);
    await prisma.paymentRefund.create({ data: { restaurantId: w.restaurantId, paymentId: order.payments[0].id, orderId: order.id, amount: 500, reason: "Cold", createdBy: "Test" } });
    await run((tx) => syncOrderLoyalty(tx, order.id));
    assert.equal(await w.points(person), 15);
  });

  test("points already spent are not turned into a debt", async () => {
    const person = await w.customer("Spent");
    const order = await w.buy(person, 3000);
    await give(person, -25);
    await refundPayment(w.owner, order.payments[0].id, "Refund after spending");
    assert.equal(await w.points(person), 0);
  });
});
