import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { after, before, describe, test } from "node:test";
import { AppError } from "@/lib/errors";
import { ACCOUNT } from "@/lib/finance/accounts";
import { once } from "@/lib/idempotency";
import { recordVerifiedGatewayPayment } from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import { assertSharedLimit } from "@/lib/rate-limit";
import { REQUEST_KEY_HEADER } from "@/lib/request-key";
import { NO_REWARDS, type PosDraft, type SubmitInput } from "@/lib/validations/pos";
import { roleAccess } from "@/lib/viewer";
import { createPublicBooking, createPublicBookingSchema, getPublicBookingInfo, listRestaurantBookings, updateRestaurantBooking } from "@/services/booking.service";
import { customerDirectory, customerQuerySchema } from "@/services/customer.service";
import { expensesResource } from "@/services/finance/expenses.service";
import { clearOldRequests } from "@/services/housekeeping.service";
import { cachedMenu } from "@/services/menu-cache.service";
import { recordTablePayment, reviewGuestPayment, updateOrderStatus } from "@/services/operations.service";
import type { PosActor } from "@/services/pos/context";
import { submitSale } from "@/services/pos/sale.service";
import { createWorkspace, removeWorkspace } from "./fixture";

interface World { id: string; slug: string; owner: PosActor; dish: string; table: string }
let mine: World;
let theirs: World;
let numbers = 0;

async function world(tag: string): Promise<World> {
  const { restaurant, owner } = await createWorkspace(prisma, `${tag}-${randomUUID().slice(0, 6)}`);
  const id = restaurant.id;
  await prisma.restaurant.update({ where: { id }, data: { openingTime: "00:00", closingTime: "23:59" } });
  const station = await prisma.kitchenStation.findFirstOrThrow({ where: { restaurantId: id } });
  const category = await prisma.menuCategory.create({ data: { restaurantId: id, name: "Food" } });
  const dish = await prisma.menuItem.create({ data: { restaurantId: id, categoryId: category.id, kitchenStationId: station.id, name: `Burger ${tag}`, basePrice: 500 } });
  const table = await prisma.table.create({ data: { restaurantId: id, number: "T-01", capacity: 4 } });
  await prisma.financeSettings.create({ data: { restaurantId: id, activatedAt: new Date() } });
  await (await import("@/services/finance/ledger.service")).ensureChart(prisma, id);
  return { id, slug: restaurant.slug, dish: dish.id, table: table.id, owner: { ...roleAccess("OWNER"), userId: owner.id, email: "o@example.test", name: "Owner", authMode: "traditional", restaurantId: id, restaurantSlug: "s", restaurantName: "R" } };
}

const order = (w: World, total = 1000, extra: object = {}) => prisma.order.create({
  data: { restaurantId: w.id, tableId: w.table, orderNumber: `H-${++numbers}`, status: "SERVED", subtotal: total, totalAmount: total, servedAt: new Date(), ...extra },
});
const saleOf = (w: World): SubmitInput => {
  const draft: PosDraft = { orderType: "TAKEAWAY", guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, notes: "", items: [{ menuItemId: w.dish, quantity: 1, modifierIds: [] }] };
  return { action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [{ method: "CASH", amount: 500 }], cashReceived: 500, draft } as SubmitInput;
};
const paidFor = async (orderId: string) => Number((await prisma.payment.aggregate({ where: { orderId, status: "SUCCEEDED" }, _sum: { amount: true } }))._sum.amount ?? 0);

/** Starts all of them in the same moment and splits the outcomes. */
async function together<T>(count: number, work: (index: number) => Promise<T>) {
  const results = await Promise.allSettled(Array.from({ length: count }, (_, i) => work(i)));
  const refused = results.flatMap((r) => (r.status === "rejected" ? [r.reason as Error] : []));
  for (const error of refused) assert.ok(error instanceof AppError, `Only clear refusals are allowed, not: ${error.stack}`);
  return { done: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])), refused };
}
const request = (path: string, key?: string) => new Request(`https://app.test${path}`, { method: "POST", headers: key ? { [REQUEST_KEY_HEADER]: key } : {} });

before(async () => { [mine, theirs] = await Promise.all([world("mine"), world("theirs")]); });
after(async () => {
  for (const w of [mine, theirs]) if (w) await removeWorkspace(prisma, w.id);
  await prisma.$disconnect();
});

describe("simultaneous payments", () => {
  test("eight devices take the whole bill at once: it is paid once", async () => {
    const { id } = await order(mine);
    const { done, refused } = await together(8, () => recordTablePayment(mine.id, mine.owner.userId, { orderId: id, amount: 1000, tipAmount: 0, method: "CASH" }));
    assert.deepEqual([done.length, refused.length], [1, 7]);
    assert.equal(await paidFor(id), 1000);
    assert.equal(await prisma.digitalReceipt.count({ where: { orderId: id } }), 1);
  });

  test("split payments sent together never exceed the bill", async () => {
    const { id } = await order(mine);
    const { done } = await together(12, () => recordTablePayment(mine.id, mine.owner.userId, { orderId: id, amount: 300, tipAmount: 0, method: "CASH" }));
    assert.equal(done.length, 3);
    assert.equal(await paidFor(id), 900);
  });

  test("a guest payment confirmed by two people is counted once", async () => {
    const { id } = await order(mine);
    const payment = await prisma.payment.create({ data: { restaurantId: mine.id, orderId: id, amount: 1000, totalPaid: 1000, tipAmount: 0, method: "CASH", provider: "GUEST_SELF_PAY", status: "PENDING" } });
    await together(5, () => reviewGuestPayment(mine.id, mine.owner.userId, payment.id, true));
    assert.equal(await paidFor(id), 1000);
    assert.equal(await prisma.digitalReceipt.count({ where: { orderId: id } }), 1);
  });

  test("a till request that is sent five times makes one sale", async () => {
    const input = saleOf(mine);
    const before = await prisma.order.count({ where: { restaurantId: mine.id } });
    await together(5, () => submitSale(mine.owner, input));
    assert.equal(await prisma.order.count({ where: { restaurantId: mine.id } }), before + 1);
    assert.equal(await prisma.payment.count({ where: { restaurantId: mine.id, amount: 500 } }), 1);
  });
});

describe("a mail server that never answers", () => {
  test("the payment is saved, the reply is quick and the failed email is recorded", async () => {
    const open: Socket[] = [];
    const silent = createServer((socket) => { open.push(socket); socket.on("error", () => {}); });
    await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
    const kept = { ...process.env };
    Object.assign(process.env, { EMAIL_PROVIDER: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: String((silent.address() as AddressInfo).port), SMTP_SECURE: "false", SMTP_USER: "nobody@example.invalid", SMTP_PASS: "test-only" });
    try {
      const { id } = await order(mine);
      const at = Date.now();
      const result = await recordTablePayment(mine.id, mine.owner.userId, { orderId: id, amount: 1000, tipAmount: 0, method: "CASH", payerEmail: "guest@example.test" });
      assert.ok(Date.now() - at < 5000, `answered after ${Date.now() - at} ms`);
      assert.equal(result.delivery.status, "SENDING");
      assert.equal(await paidFor(id), 1000);
      const state = async () => ((await prisma.digitalReceipt.findFirstOrThrow({ where: { orderId: id } })).payload as { delivery?: { status: string; reason?: string } }).delivery;
      for (let i = 0; i < 60 && (await state())?.status === "SENDING"; i++) await new Promise((done) => setTimeout(done, 250));
      assert.deepEqual([(await state())?.status, (await state())?.reason], ["FAILED", "NETWORK_ERROR"]);
      assert.equal(await paidFor(id), 1000, "the payment stays");
    } finally {
      for (const key of ["EMAIL_PROVIDER", "SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS"]) { if (kept[key] === undefined) delete process.env[key]; else process.env[key] = kept[key]; }
      open.forEach((socket) => socket.destroy());
      silent.close();
    }
  });
});

describe("online payments", () => {
  const paid = (orderId: string, reference: string, status = "SUCCEEDED") => recordVerifiedGatewayPayment({ provider: "stripe", providerReference: reference, eventId: `evt-${reference}-${status}`, orderId, status: status as "SUCCEEDED", amount: 1000, isTestMode: true });

  test("the same event delivered six times credits the order once", async () => {
    const { id } = await order(mine);
    await together(6, () => paid(id, "cs_a"));
    assert.equal(await paidFor(id), 1000);
    assert.equal(await prisma.digitalReceipt.count({ where: { orderId: id } }), 1);
  });

  test("a refunded payment is not turned back into a paid one by an old event", async () => {
    const { id } = await order(mine);
    await paid(id, "cs_b");
    await paid(id, "cs_b", "REFUNDED");
    await paid(id, "cs_b");
    assert.equal(await paidFor(id), 0);
  });

  test("a second charge is recorded and staff are told", async () => {
    const { id } = await order(mine);
    await paid(id, "cs_c");
    await paid(id, "cs_d");
    assert.equal(await paidFor(id), 2000);
    assert.equal(await prisma.staffAlert.count({ where: { restaurantId: mine.id, dedupeKey: { startsWith: "paid-twice:" } } }), 1);
  });

  test("a late failure of an older page does not undo a payment", async () => {
    const { id } = await order(mine);
    await paid(id, "cs_e");
    await paid(id, "cs_old", "FAILED");
    assert.equal(await paidFor(id), 1000);
  });
});

describe("repeated requests", () => {
  test("the same key gives the first answer and does the work once", async () => {
    const key = randomUUID();
    let runs = 0;
    const work = async () => { runs++; await new Promise((done) => setTimeout(done, 100)); return { saved: runs }; };
    const replies = await Promise.all(Array.from({ length: 6 }, () => once({ userId: "u1" }, request("/api/x", key), work)));
    assert.equal(runs, 1);
    for (const reply of replies) assert.deepEqual(await reply.json(), { saved: 1 });
    await once({ userId: "u2" }, request("/api/x", key), work);
    await once({ userId: "u1" }, request("/api/y", key), work);
    assert.equal(runs, 3, "another person or address is another request");
  });

  test("a refused request may be corrected and sent again; a crashed one may not", async () => {
    const refused = randomUUID();
    await assert.rejects(once({ userId: "u" }, request("/r", refused), async () => { throw new AppError("Too high", 422); }));
    assert.equal((await once({ userId: "u" }, request("/r", refused), async () => ({ ok: 1 }))).status, 200);
    const crashed = randomUUID();
    await assert.rejects(once({ userId: "u" }, request("/r", crashed), async () => { throw new Error("connection lost"); }));
    await assert.rejects(once({ userId: "u" }, request("/r", crashed), async () => ({ ok: 1 })), (e: AppError) => e.code === "RESULT_UNKNOWN");
  });

  test("a shared limit lets exactly the allowed number through", async () => {
    const key = `test:${randomUUID()}`;
    const { done, refused } = await together(20, () => assertSharedLimit(key, 5, 60_000));
    assert.deepEqual([done.length, refused.length], [5, 15]);
    const [row] = await prisma.rateLimit.findMany({ orderBy: { resetAt: "desc" }, take: 1 });
    assert.ok(!row.key.includes("test:"), "only a hash is stored");
  });

  test("old keys are cleared and recent ones stay", async () => {
    await prisma.requestKey.create({ data: { id: "old", status: "DONE", createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    const recent = await prisma.requestKey.count({ where: { createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
    assert.ok((await clearOldRequests())!.keys >= 1);
    assert.equal(await prisma.requestKey.count(), recent);
  });
});

describe("orders and expenses", () => {
  test("approving and cancelling in the same moment has one winner", async () => {
    const { id } = await order(mine, 1000, { status: "PENDING_APPROVAL", servedAt: null });
    const { done } = await together(2, (i) => updateOrderStatus(mine.owner, id, i ? "CANCELLED" : "APPROVED"));
    const { status } = await prisma.order.findUniqueOrThrow({ where: { id } });
    assert.ok(done.length === 1 ? ["APPROVED", "CANCELLED"].includes(status) : status === "CANCELLED", `${done.length} ${status}`);
  });

  test("eight tills sell the last three portions: three sales, stock never below zero", async () => {
    const w = await world("stock");
    try {
      const beef = await prisma.ingredient.create({ data: { restaurantId: w.id, name: "Beef", baseUnit: "g", purchaseUnit: "kg", averageCost: 1 } });
      await prisma.ingredientBatch.create({ data: { restaurantId: w.id, ingredientId: beef.id, received: 300, remaining: 300, unitCost: 1 } });
      await prisma.recipe.create({ data: { restaurantId: w.id, name: "Burger", menuItemId: w.dish, lines: { create: { ingredientId: beef.id, quantity: 100, unit: "g" } } } });
      await prisma.inventorySettings.create({ data: { restaurantId: w.id, enabled: true, enabledAt: new Date(0) } });
      const { done, refused } = await together(8, () => submitSale(w.owner, saleOf(w)));
      assert.deepEqual([done.length, refused.length], [3, 5]);
      assert.ok(refused.every((e) => /Not enough Beef/.test(e.message)));
      const { reserved } = await prisma.ingredient.findUniqueOrThrow({ where: { id: beef.id } });
      const { _sum } = await prisma.ingredientBatch.aggregate({ where: { ingredientId: beef.id }, _sum: { remaining: true } });
      assert.equal(Number(_sum.remaining) - Number(reserved), 0);
      assert.equal(await prisma.order.count({ where: { restaurantId: w.id } }), 3, "refused sales leave no order behind");
    } finally { await removeWorkspace(prisma, w.id); }
  });

  test("an expense paid by four people at once is paid once", async () => {
    const expense = await prisma.expense.create({ data: { restaurantId: mine.id, title: "Rent", categoryCode: "6100", amount: 5000, status: "APPROVED", date: new Date(), submittedBy: "Owner", submittedById: mine.owner.userId } });
    await together(4, () => expensesResource.actions!.pay.run(mine.owner, { id: expense.id, amount: 5000, accountCode: ACCOUNT.cash }));
    const [saved, payments] = await Promise.all([prisma.expense.findUniqueOrThrow({ where: { id: expense.id } }), prisma.expensePayment.aggregate({ where: { expenseId: expense.id }, _sum: { amount: true }, _count: true })]);
    assert.deepEqual([Number(saved.paidAmount), Number(payments._sum.amount), payments._count], [5000, 5000, 1]);
  });
});

describe("tables and bookings", () => {
  const tomorrow = () => { const d = new Date(Date.now() + 86_400_000); return d.toISOString().slice(0, 10); };
  const booking = (i: number, extra: object = {}) => createPublicBookingSchema.parse({ guestName: `Guest ${i}`, guestPhone: `+92300123456${i}`, partySize: 4, reservedFor: `${tomorrow()}T19:00`, ...extra });

  test("six parties want the last table: one gets it", async () => {
    const { done } = await together(6, (i) => createPublicBooking(mine.slug, booking(i), () => undefined));
    assert.equal(done.length, 1);
    assert.equal(await prisma.tableBooking.count({ where: { restaurantId: mine.id, status: { not: "CANCELLED" } } }), 1);
  });

  test("someone else's phone number does not open their booking", async () => {
    const found = JSON.stringify(await getPublicBookingInfo(mine.slug, "+923001234560", {}, () => undefined));
    const all = await prisma.tableBooking.findMany({ where: { restaurantId: mine.id } });
    for (const row of all) assert.ok(!found.includes(row.guestName), "the name stays private");
  });

  test("an early reservation stays on the staff list behind sixty newer ones", async () => {
    const early = await prisma.tableBooking.create({ data: { restaurantId: theirs.id, type: "RESERVATION", status: "CONFIRMED", guestName: "Early", guestPhone: "+923", partySize: 2, reservedFor: new Date(Date.now() + 3_600_000), createdAt: new Date(Date.now() - 30 * 86_400_000) } });
    await prisma.tableBooking.createMany({ data: Array.from({ length: 70 }, (_, i) => ({ restaurantId: theirs.id, type: "WAITLIST" as const, status: "CANCELLED" as const, guestName: `W${i}`, guestPhone: "+92", partySize: 2 })) });
    assert.ok((await listRestaurantBookings(theirs.id)).some((b) => b.id === early.id));
  });
});

describe("restaurants stay apart", () => {
  test("another restaurant's order, booking and payment cannot be changed", async () => {
    const { id } = await order(theirs);
    const booking = await prisma.tableBooking.findFirstOrThrow({ where: { restaurantId: theirs.id } });
    const blocked = (work: Promise<unknown>) => assert.rejects(work, (e: AppError) => e.statusCode === 404);
    await blocked(updateOrderStatus(mine.owner, id, "COMPLETED"));
    await blocked(recordTablePayment(mine.id, mine.owner.userId, { orderId: id, amount: 1, tipAmount: 0, method: "CASH" }));
    await blocked(updateRestaurantBooking(mine.id, booking.id, { status: "CANCELLED" }));
    assert.equal(await paidFor(id), 0);
  });

  test("the cached menu is separate for each restaurant and follows every change", async () => {
    const names = (w: World) => cachedMenu(w.id, "test", async () => (await prisma.menuItem.findMany({ where: { restaurantId: w.id }, select: { name: true } })).map((d) => d.name));
    assert.deepEqual([await names(mine), await names(theirs)], [["Burger mine"], ["Burger theirs"]]);
    await prisma.$executeRaw`UPDATE "MenuItem" SET name = 'Changed directly' WHERE id = ${mine.dish}`;
    assert.deepEqual([await names(mine), await names(theirs)], [["Changed directly"], ["Burger theirs"]]);
    const variant = await prisma.menuItemVariant.create({ data: { menuItemId: mine.dish, name: "Large", priceDelta: 100 } });
    let loads = 0;
    const count = () => cachedMenu(mine.id, "count", async () => ++loads);
    assert.deepEqual([await count(), await count()], [1, 1]);
    await prisma.menuItemVariant.update({ where: { id: variant.id }, data: { priceDelta: 150 } });
    assert.equal(await count(), 2);
    await prisma.menuItemVariant.delete({ where: { id: variant.id } });
    assert.equal(await count(), 3);
  });

  test("the customer list counts all orders, pages correctly and shows only its own people", async () => {
    const people = await Promise.all(Array.from({ length: 7 }, (_, i) => prisma.customer.create({ data: { restaurantId: mine.id, name: `Person ${i}%`, email: `p${i}@example.test`, loyaltyPoints: i * 10 } })));
    await prisma.customer.create({ data: { restaurantId: theirs.id, name: "Person of others", email: "p0@example.test" } });
    for (let i = 0; i < 20; i++) await order(mine, 100, { customerId: people[0].id });
    await order(mine, 9999, { customerId: people[0].id, status: "CANCELLED" });
    const ask = (query: object) => customerDirectory(mine.id, customerQuerySchema.parse(query));
    const [first, second, third] = [await ask({ size: 3 }), await ask({ size: 3, page: 2 }), await ask({ size: 3, page: 3 })];
    assert.deepEqual([first.customers[0].totalSpent, first.customers[0].ordersCount, first.customers[0].recentOrders.length], [2000, 21, 15]);
    assert.deepEqual([first.matching, first.pages, first.summary.total, first.summary.points], [7, 3, 7, 210]);
    assert.equal(new Set([first, second, third].flatMap((p) => p.customers.map((c) => c.id))).size, 7);
    assert.equal((await ask({ q: "person 3" })).matching, 1);
    assert.equal((await ask({ q: "%" })).matching, 7, "a percent sign is text, not a wildcard");
    assert.equal((await ask({ q: "_" })).matching, 0);
    assert.equal((await ask({ q: `CUS-${people[2].id.slice(-6)}` })).customers[0].id, people[2].id);
    assert.equal((await ask({ filter: "REWARD_READY" })).matching, 2);
    assert.equal((await ask({ size: 1, customer: people[5].id })).linked?.id, people[5].id);
    assert.equal((await ask({ page: 99, size: 3 })).page, 3);
  });
});
