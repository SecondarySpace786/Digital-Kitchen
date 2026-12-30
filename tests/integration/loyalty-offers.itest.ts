import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { profitAndLoss, trialBalance } from "@/lib/finance/statements";
import { getZonedParts } from "@/lib/timezone";
import { acceptInvitation } from "@/services/loyalty/customer-rewards.service";
import { runMemberAction } from "@/services/loyalty/members.service";
import { reconcile, type Tx } from "@/services/loyalty/ledger.service";
import { enroll, reviewLevel } from "@/services/loyalty/membership.service";
import { issueVoucher } from "@/services/loyalty/voucher.service";
import { ensureChart, balances, syncLedger } from "@/services/finance/ledger.service";
import { cancelOrder, refundPayment } from "@/services/pos/sale.service";
import { loyaltyWorld, one, removeWorlds, type LoyaltyWorld } from "./loyalty-world";

let w: LoyaltyWorld;
const ids: string[] = [];
const run = <T>(work: (tx: Tx) => Promise<T>) => prisma.$transaction(work, { timeout: 20_000, maxWait: 20_000 });
const offer = (data: object) => prisma.loyaltyOffer.create({ data: { restaurantId: w.restaurantId, kind: "COUPON", name: `Offer ${randomUUID().slice(0, 5)}`, type: "PERCENT", config: { percent: 10 }, ...data } as never });
const at = async (customerId: string | null, price: number, extra: object = {}) => w.place(customerId, [one(await w.dish(`Meal ${randomUUID().slice(0, 5)}`, price))], extra);
const voucher = (customerId: string, data: object) => run(async (tx) => (await issueVoucher(tx, { restaurantId: w.restaurantId, customerId, key: randomUUID(), source: "STAFF", name: "Test voucher", type: "FIXED", config: { amount: 100 }, ...data })).voucher);

before(async () => { w = await loyaltyWorld("offers", { taxRate: 10, serviceChargeRate: 0 }); ids.push(w.restaurantId); });
after(async () => {
  assert.deepEqual((await reconcile(w.restaurantId)).mismatches, []);
  await removeWorlds(ids);
});

describe("coupons", () => {
  before(async () => { await offer({ code: "WELCOME20", config: { percent: 20, maxDiscount: 500 }, minOrder: 1000 }); });
  test("WELCOME20 is refused below the minimum", async () => { await assert.rejects(at(null, 800, { couponCode: "welcome20" }), /1,?000/); });
  for (const [price, off] of [[1000, 200], [2000, 400], [5000, 500]] as const) {
    test(`WELCOME20 on ${price} takes ${off} off`, async () => { assert.equal(Number((await at(null, price, { couponCode: "WELCOME20" })).discountAmount), off); });
  }
  test("unknown, ended and another restaurant's codes are refused", async () => {
    await offer({ code: "OLD", endsAt: new Date(Date.now() - 1000) });
    await assert.rejects(at(null, 1000, { couponCode: "NOPE" }), /not valid/);
    await assert.rejects(at(null, 1000, { couponCode: "OLD" }));
    const other = await loyaltyWorld("elsewhere");
    ids.push(other.restaurantId);
    await prisma.loyaltyOffer.create({ data: { restaurantId: other.restaurantId, kind: "COUPON", code: "THEIRS", name: "Theirs", type: "FIXED", config: { amount: 100 } } });
    await assert.rejects(at(null, 1000, { couponCode: "THEIRS" }), /not valid/);
  });
  test("one use left and two orders at once: one gets it, and a cancelled order frees it", async () => {
    await offer({ code: "LAST", type: "FIXED", config: { amount: 50 }, usageLimit: 1 });
    const results = await Promise.allSettled([at(null, 1000, { couponCode: "LAST" }), at(null, 1000, { couponCode: "LAST" })]);
    const won = results.filter((r) => r.status === "fulfilled");
    assert.equal(won.length, 1);
    await cancelOrder(w.owner, won[0].value.id);
    assert.equal(Number((await at(null, 1000, { couponCode: "LAST" })).discountAmount), 50);
  });
  test("a price that changed since it was shown is refused", async () => { await assert.rejects(at(null, 1000, { couponCode: "WELCOME20", expectedDiscount: 300 }), /changed/); });
  test("buy one get one takes the cheaper dish off", async () => {
    await offer({ code: "BOGO", type: "BUY_X_GET_Y", config: { buy: 1, get: 1 } });
    const order = await w.place(null, [one(await w.dish("Dear", 900)), one(await w.dish("Cheap", 400))], { couponCode: "BOGO" });
    assert.equal(Number(order.discountAmount), 400);
  });
  test("free delivery removes the delivery fee and nothing else", async () => {
    await prisma.deliverySettings.create({ data: { restaurantId: w.restaurantId, defaultFee: 150 } });
    await offer({ code: "FREEDEL", type: "FREE_DELIVERY", config: {} });
    const order = await at(null, 1000, { couponCode: "FREEDEL", orderType: "DELIVERY", deliveryPhone: "+920001234567", deliveryAddress: "12 Test Street, Lahore", guestName: "Tester" });
    assert.deepEqual([Number(order.deliveryFee), Number(order.discountAmount)], [0, 0]);
  });
});

describe("stacking", () => {
  test("2,000 - 200 level - 100 coupon = 1,700; tax 170 and service 85 make 1,955 everywhere", async () => {
    const { restaurantId } = w;
    await prisma.financeSettings.create({ data: { restaurantId, activatedAt: new Date() } });
    await ensureChart(prisma, restaurantId);
    await prisma.restaurant.update({ where: { id: restaurantId }, data: { serviceChargeRate: 5 } });
    const level = await prisma.membershipLevel.create({ data: { restaurantId, name: "Ten", rank: 50, discountPercent: 10, minSpend: 9_999_999 } });
    await offer({ code: "MINUS100", type: "FIXED", config: { amount: 100 } });
    const person = await w.customer("Stack");
    await run((tx) => enroll(tx, restaurantId, person, "STAFF"));
    await prisma.membership.update({ where: { customerId: person }, data: { levelId: level.id, levelLocked: true, levelUntil: new Date(Date.now() + 86_400_000) } });
    const table = await prisma.table.create({ data: { restaurantId, number: "S1" } });
    const order = await at(person, 2000, { couponCode: "MINUS100", orderType: "DINE_IN", tableId: table.id });
    assert.deepEqual([order.discountAmount, order.taxAmount, order.serviceCharge, order.totalAmount].map(Number), [300, 170, 85, 1955]);
    assert.deepEqual(order.benefits.map((b) => [b.kind, Number(b.amount)]).sort(), [["COUPON", 100], ["LEVEL", 200]]);
    await w.finish(order.id);
    await syncLedger(restaurantId);
    const books = await balances(restaurantId);
    assert.equal(profitAndLoss(books).netSales, 1700 + 85, "food after discounts, plus the service charge");
    assert.equal(trialBalance(books).balanced, true);
    await prisma.restaurant.update({ where: { id: restaurantId }, data: { serviceChargeRate: 0 } });
  });

  test("a coupon beside a happy hour: only the better one counts", async () => {
    const now = getZonedParts(new Date(), "Asia/Karachi");
    const today = new Date(Date.UTC(now.year, now.month - 1, now.day)).getUTCDay();
    const happy = await offer({ kind: "HAPPY_HOUR", code: null, name: "All day", config: { percent: 30 }, window: { days: [today, (today + 1) % 7], from: "00:00", to: "23:59" }, perCustomer: null });
    await assert.rejects(at(null, 1000, { couponCode: "WELCOME20" }), /already saves more/);
    assert.equal(Number((await at(null, 1000)).discountAmount), 300);
    await prisma.loyaltyOffer.update({ where: { id: happy.id }, data: { isActive: false } });
  });
});

describe("vouchers", () => {
  test("one voucher, two orders at once: used once", async () => {
    const person = await w.customer("Double");
    const mine = await voucher(person, {});
    const results = await Promise.allSettled([at(person, 1000, { voucherIds: [mine.id] }), at(person, 1000, { voucherIds: [mine.id] })]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  });
  test("nobody can use another customer's voucher, or one the cashier did not check", async () => {
    const [a, b] = await Promise.all([w.customer("Mine"), w.customer("Thief")]);
    const mine = await voucher(a, {});
    await assert.rejects(at(b, 1000, { voucherIds: [mine.id] }), /already used or has expired/);
    await assert.rejects(at(a, 1000, { voucherIds: [mine.id], identityChecked: false }), /Check that this is/);
  });
  test("a free dish is cooked and costed, and costs the customer nothing", async () => {
    const { restaurantId } = w;
    const cake = await w.dish("Cake", 350);
    const flour = await prisma.ingredient.create({ data: { restaurantId, name: "Flour", baseUnit: "g", purchaseUnit: "kg", averageCost: 1 } });
    await prisma.ingredientBatch.create({ data: { restaurantId, ingredientId: flour.id, received: 1000, remaining: 1000, unitCost: 1 } });
    await prisma.recipe.create({ data: { restaurantId, name: "Cake", menuItemId: cake, lines: { create: { ingredientId: flour.id, quantity: 100, unit: "g" } } } });
    await prisma.inventorySettings.create({ data: { restaurantId, enabled: true, enabledAt: new Date(0) } });
    const person = await w.customer("Sweet");
    const free = await voucher(person, { type: "FREE_DISH", config: { menuItemId: cake }, name: "Free cake" });
    const order = await at(person, 1000, { voucherIds: [free.id] });
    assert.equal(order.items.length, 2);
    assert.deepEqual([order.subtotal, order.discountAmount, order.taxAmount, order.totalAmount].map(Number), [1350, 350, 100, 1100]);
    await w.finish(order.id);
    const left = await prisma.ingredientBatch.aggregate({ where: { ingredientId: flour.id }, _sum: { remaining: true } });
    assert.equal(Number(left._sum.remaining), 900);
    assert.equal(await w.points(person), 10, "points only for what was paid");
  });
  test("a free dish alone is a finished order without a payment", async () => {
    const pie = await w.dish("Pie", 200);
    const person = await w.customer("Pie");
    const free = await voucher(person, { type: "FREE_DISH", config: { menuItemId: pie } });
    const order = await w.place(person, [one(pie)], { voucherIds: [free.id] });
    assert.equal(Number(order.totalAmount), 0);
    await w.cook(order.id);
    assert.equal((await w.read(order.id)).status, "COMPLETED");
    assert.equal((await prisma.voucher.findUniqueOrThrow({ where: { id: free.id } })).status, "USED");
  });
});

describe("levels", () => {
  test("spending raises a level, a refund lowers it, and staff changes need a reason", async () => {
    const { restaurantId } = w;
    await prisma.membershipLevel.createMany({ data: [{ restaurantId, name: "Bronze", rank: 1 }, { restaurantId, name: "Silver", rank: 2, minSpend: 5000 }, { restaurantId, name: "Gold", rank: 3, minSpend: 10_000 }] });
    const person = await w.customer("Climber");
    const nameOf = async () => { const m = await prisma.membership.findUniqueOrThrow({ where: { customerId: person } }); return (await prisma.membershipLevel.findUnique({ where: { id: m.levelId ?? "" } }))?.name; };
    await w.buy(person, 1000);
    assert.equal(await nameOf(), "Bronze");
    const big = await w.buy(person, 9000);
    assert.equal(await nameOf(), "Gold", "it may skip a level");
    await refundPayment(w.owner, big.payments[0].id, "Refunded party");
    assert.equal(await nameOf(), "Bronze");
    const settings = await w.settings();
    await run((tx) => reviewLevel(tx, restaurantId, person, settings));
    const events = await prisma.membershipEvent.findMany({ where: { customerId: person, kind: { in: ["UPGRADED", "DOWNGRADED"] } } });
    assert.equal(events.filter((e) => e.toLevel === "Gold").length, 1);
    await assert.rejects(runMemberAction(w.actorOf("CASHIER"), { action: "adjust", customerId: person, points: 100, reason: "Friend", requestId: randomUUID() }), /cannot change/);
    await assert.rejects(runMemberAction(w.actorOf("MANAGER"), { action: "adjust", customerId: person, points: 6000, reason: "Too many", requestId: randomUUID() }), /owner/);
  });
  test("a paused member keeps the balance but earns and spends nothing", async () => {
    const person = await w.customer("Paused");
    await w.buy(person, 1000);
    const mine = await voucher(person, {});
    await runMemberAction(w.owner, { action: "suspend", customerId: person, reason: "Shared account" });
    await assert.rejects(at(person, 1000, { voucherIds: [mine.id] }), /paused/);
    await w.buy(person, 1000);
    assert.equal(await w.points(person), 10);
  });
});

describe("stamp cards", () => {
  test("buy 5, get one free: one reward at 5, one more at 10, taken back on a refund", async () => {
    const coffee = await w.dish("Coffee", 300);
    await prisma.stampCard.create({ data: { restaurantId: w.restaurantId, name: "Coffee card", mode: "QUANTITY", target: 5, productIds: [coffee], reward: { name: "Free coffee", type: "FREE_DISH", config: { menuItemId: coffee } } } });
    const person = await w.customer("Barista");
    const cards = () => prisma.voucher.count({ where: { customerId: person, source: "STAMP", status: "ACTIVE" } });
    const buy = async (n: number) => w.finish((await w.place(person, [one(coffee, n)])).id);
    await buy(4);
    assert.equal(await cards(), 0);
    const fifth = await buy(1);
    assert.equal(await cards(), 1);
    await refundPayment(w.owner, fifth.payments[0].id, "Cold coffee");
    assert.equal(await cards(), 0);
    await buy(6);
    assert.equal(await cards(), 2);
  });
});

describe("referrals", () => {
  test("a friend's first finished order pays the bonus once; no self-invites; a refund takes it back", async () => {
    await w.program({ earn: { mode: "SPEND" }, referral: { enabled: true, referrerPoints: 100, refereePercent: 10, minOrder: 500 } });
    const { restaurantId } = w;
    const [host, friend] = await Promise.all([w.customer("Host"), w.customer("Friend")]);
    const member = await run((tx) => enroll(tx, restaurantId, host, "CUSTOMER"));
    await run((tx) => enroll(tx, restaurantId, friend, "CUSTOMER"));
    await assert.rejects(run((tx) => acceptInvitation(tx, restaurantId, host, member.referralCode, member.referralCode)), /yourself/);
    await run((tx) => acceptInvitation(tx, restaurantId, friend, member.referralCode));
    await assert.rejects(run((tx) => acceptInvitation(tx, restaurantId, friend, member.referralCode)), /already/);
    await w.buy(friend, 400);
    assert.equal(await w.points(host), 0, "below the minimum");
    const order = await w.buy(friend, 1000);
    await w.buy(friend, 1000);
    assert.equal(await w.points(host), 100);
    await refundPayment(w.owner, order.payments[0].id, "Refunded");
    assert.equal(await w.points(host), 0);
    await assert.rejects(run((tx) => acceptInvitation(tx, restaurantId, host, member.referralCode)));
  });
});
