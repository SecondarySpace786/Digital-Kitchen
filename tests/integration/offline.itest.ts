import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { trialBalance } from "@/lib/finance/statements";
import { isValidPublicOrderNumber } from "@/lib/order-number";
import { prisma } from "@/lib/prisma";
import type { OfflineAction } from "@/lib/validations/offline";
import { NO_REWARDS, type PosDraft, type SubmitInput } from "@/lib/validations/pos";
import { roleAccess } from "@/lib/viewer";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { drawerResource } from "@/services/finance/money.service";
import { discardOfflineSale, offlineOverview, syncOfflineSale } from "@/services/offline/offline-sale.service";
import { issueOrderNumber, issueOrderNumbers, orderNumberUsage } from "@/services/orders/order-number.service";
import type { PosActor } from "@/services/pos/context";
import { getSlip } from "@/services/pos/catalog.service";
import { cancelOrder, submitSale } from "@/services/pos/sale.service";
import { guestOrderSchema } from "@/lib/validations/guest";
import { withoutOrdered, type EarlierOrder } from "@/lib/cx/unconfirmed-send";
import { AppError } from "@/lib/errors";
import { placeGuestOrder } from "@/services/guest.service";
import { createPublicDeliveryOrder, createPublicDeliveryOrderSchema } from "@/services/public-delivery.service";
import { createWorkspace } from "./fixture";

type Sync = Extract<OfflineAction, { action: "sync" }>;
let owner: PosActor, cashier: PosActor, waiter: PosActor, stranger: PosActor;
let restaurantId: string, burger: string, tableId: string, chicken: string;
const workspaces: string[] = [];
const MINUTE = 60_000;

const actorOf = (role: "OWNER" | "CASHIER" | "WAITER", userId: string, id: string): PosActor => ({
  ...roleAccess(role), userId, email: "t@example.test", name: role, authMode: "traditional", restaurantId: id, restaurantSlug: "t", restaurantName: "T",
});
const draft = (quantity = 1, extra: Partial<PosDraft> = {}): PosDraft => ({
  orderType: "TAKEAWAY", guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, notes: "",
  items: [{ menuItemId: burger, quantity, modifierIds: [] }], ...extra,
});
const sale = (extra: Partial<SubmitInput>): SubmitInput => ({ action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [], cashReceived: 0, ...extra });
const cash = (amount: number) => (amount ? [{ method: "CASH" as const, amount }] : []);

/** A sale as a device saves it while it has no connection. */
function taken(quantity: number, paid: number, extra: { by?: PosActor; minutesAgo?: number; total?: number; sale?: Partial<SubmitInput>; draft?: Partial<PosDraft>; price?: number } = {}): Sync["operation"] {
  const id = randomUUID();
  const by = extra.by ?? cashier;
  const now = Date.now();
  const body = sale({ requestId: id, draft: draft(quantity, extra.draft), tenders: cash(paid), cashReceived: paid, ...extra.sale });
  return {
    id, restaurantId: by.restaurantId, takenById: by.userId, takenByName: by.name ?? "", localReference: `LOCAL-${100000 + Math.floor(Math.random() * 900000)}`, deviceId: "till-1",
    takenAt: new Date(now - (extra.minutesAgo ?? 1) * MINUTE).toISOString(), sentAt: new Date(now).toISOString(), total: extra.total ?? quantity * 500, withOffers: false, sale: body,
    sold: { lines: body.draft ? [{ name: "Burger", unitPrice: extra.price ?? 500 }] : [], taxRate: 0, serviceRate: 0, deliveryFee: 0 },
  };
}
const send = (operation: Sync["operation"], decision?: Sync["decision"], actor: PosActor = cashier) => syncOfflineSale(actor, { action: "sync", operation, decision });
const done = async (reply: ReturnType<typeof send>) => { const r = await reply; assert.equal(r.status, "SYNCED", JSON.stringify(r)); return r as Extract<typeof r, { status: "SYNCED" }>; };
const review = async (reply: ReturnType<typeof send>) => { const r = await reply; assert.equal(r.status, "REVIEW", JSON.stringify(r)); return r as Extract<typeof r, { status: "REVIEW" }>; };

const counts = async () => ({
  orders: await prisma.order.count({ where: { restaurantId } }), items: await prisma.orderItem.count({ where: { order: { restaurantId } } }), payments: await prisma.payment.count({ where: { restaurantId } }),
  stock: await prisma.stockMovement.count({ where: { restaurantId } }), numbers: await prisma.issuedOrderNumber.count({ where: { restaurantId } }),
});
const grew = async (before: Awaited<ReturnType<typeof counts>>) => { const now = await counts(); return Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v - before[k as keyof typeof before]])); };

before(async () => {
  const mine = await createWorkspace(prisma, `off-${randomUUID().slice(0, 6)}`);
  const other = await createWorkspace(prisma, `oth-${randomUUID().slice(0, 6)}`);
  workspaces.push(mine.restaurant.id, other.restaurant.id);
  restaurantId = mine.restaurant.id;
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { taxRate: 0, serviceChargeRate: 0 } });
  const person = (role: "CASHIER" | "WAITER") => prisma.user.create({ data: { restaurantId, name: role, email: `${randomUUID()}@example.test`, passwordHash: "x", role } });
  owner = actorOf("OWNER", mine.owner.id, restaurantId);
  cashier = actorOf("CASHIER", (await person("CASHIER")).id, restaurantId);
  waiter = actorOf("WAITER", (await person("WAITER")).id, restaurantId);
  stranger = actorOf("OWNER", other.owner.id, other.restaurant.id);
  const station = await prisma.kitchenStation.findFirstOrThrow({ where: { restaurantId } });
  const category = await prisma.menuCategory.create({ data: { restaurantId, name: "Food" } });
  burger = (await prisma.menuItem.create({ data: { restaurantId, categoryId: category.id, kitchenStationId: station.id, name: "Burger", basePrice: 500 } })).id;
  tableId = (await prisma.table.create({ data: { restaurantId, number: "T-01" } })).id;
  chicken = (await prisma.ingredient.create({ data: { restaurantId, name: "Chicken", baseUnit: "g", purchaseUnit: "kg", averageCost: 1 } })).id;
  await prisma.ingredientBatch.create({ data: { restaurantId, ingredientId: chicken, received: 1_000_000, remaining: 1_000_000, unitCost: 1 } });
  await prisma.recipe.create({ data: { restaurantId, name: "Burger", menuItemId: burger, lines: { create: { ingredientId: chicken, quantity: 100, unit: "g" } } } });
  await prisma.inventorySettings.create({ data: { restaurantId, enabled: true, enabledAt: new Date(0) } });
  await prisma.financeSettings.create({ data: { restaurantId, activatedAt: new Date(0) } });
  const { ensureChart } = await import("@/services/finance/ledger.service");
  await ensureChart(prisma, restaurantId);
});

after(async () => {
  const where = { restaurantId: { in: workspaces } };
  await prisma.recipe.deleteMany({ where });
  await prisma.journalEntry.deleteMany({ where });
  await prisma.restaurant.deleteMany({ where: { id: { in: workspaces } } });
  await prisma.$disconnect();
});

describe("order numbers", () => {
  const issue = (ids: string[], draw?: () => number) => prisma.$transaction((tx) => issueOrderNumbers(tx, restaurantId, ids, draw), { timeout: 60_000, maxWait: 20_000 });

  test("orders taken at the same moment all get different six-digit numbers", async () => {
    const numbers = await Promise.all(Array.from({ length: 40 }, () => prisma.$transaction((tx) => issueOrderNumber(tx, restaurantId, randomUUID()), { timeout: 60_000, maxWait: 60_000 })));
    assert.equal(new Set(numbers).size, 40);
    assert.ok(numbers.every(isValidPublicOrderNumber));
  });

  test("the same draw in two transactions at once goes to only one of them", async () => {
    const draws = () => { const mine = [345_678, 345_679 + Math.floor(Math.random() * 1000)]; return () => mine.shift() ?? 200_000 + Math.floor(Math.random() * 100_000); };
    const [a, b] = await Promise.all([issue([randomUUID()], draws()), issue([randomUUID()], draws())]);
    assert.notEqual(a[0], b[0]);
    assert.ok([a[0], b[0]].includes("ORD-345678"));
  });

  test("a number is never given out again, even after its order is deleted", async () => {
    const { orderIds } = await submitSale(owner, sale({ draft: draft() }));
    const gone = await prisma.order.findUniqueOrThrow({ where: { id: orderIds[0] } });
    await prisma.order.delete({ where: { id: gone.id } });
    const used = Number(gone.orderNumber.slice(4));
    const draw = [used, used, used];
    const [next] = await issue([randomUUID()], () => draw.shift() ?? 777_001);
    assert.equal(next, "ORD-777001");
  });

  test("two restaurants may hold the same number", async () => {
    const both = await Promise.all([restaurantId, stranger.restaurantId].map((id) => prisma.$transaction((tx) => issueOrderNumbers(tx, id, [randomUUID()], () => 888_123))));
    assert.deepEqual(both, [["ORD-888123"], ["ORD-888123"]]);
  });

  test("the last free numbers are found, then the restaurant is told plainly that none are left", async () => {
    const full = await createWorkspace(prisma, `full-${randomUUID().slice(0, 6)}`);
    workspaces.push(full.restaurant.id);
    const id = full.restaurant.id;
    await prisma.$executeRaw`INSERT INTO "IssuedOrderNumber" ("restaurantId", "value", "orderId") SELECT ${id}, v, 'x' FROM generate_series(100000, 999999) v WHERE v NOT IN (123456, 654321, 999999)`;
    assert.deepEqual(await orderNumberUsage(id), { used: 899_997, total: 900_000, percent: 100, nearlyUsedUp: true });
    const give = (count: number) => prisma.$transaction((tx) => issueOrderNumbers(tx, id, Array.from({ length: count }, () => randomUUID())), { timeout: 60_000 });
    assert.deepEqual(new Set([...(await give(1)), ...(await give(2))]), new Set(["ORD-123456", "ORD-654321", "ORD-999999"]));
    await assert.rejects(give(1), /used every six-digit order number/);
  });
});

describe("a sale taken without a connection", () => {
  test("it arrives once: order, cash, receipt, stock and books match the same sale made online", async () => {
    const start = await counts();
    await submitSale(cashier, sale({ draft: draft(3), tenders: cash(1500), cashReceived: 2000 }));
    const online = await grew(start);
    const middle = await counts();
    const operation = taken(3, 1500, { sale: { cashReceived: 2000 } });
    const reply = await done(send(operation));
    assert.deepEqual(await grew(middle), online);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: reply.orderIds[0] }, include: { payments: true } });
    assert.equal(reply.orderNumber, order.orderNumber);
    assert.ok(isValidPublicOrderNumber(order.orderNumber));
    assert.match(order.notes ?? "", new RegExp(operation.localReference));
    assert.deepEqual([Number(order.totalAmount), order.payments.length, Number(order.payments[0].amount)], [1500, 1, 1500]);
    const slip = await getSlip(cashier, reply.orderIds);
    assert.deepEqual([slip.total, slip.change, slip.balance], [1500, 500, 0]);
    await syncLedger(restaurantId);
    assert.equal(trialBalance(await balances(restaurantId)).balanced, true);
  });

  test("sent again, and by several tabs at once, it changes nothing", async () => {
    const operation = taken(2, 1000);
    const start = await counts();
    const replies = await Promise.all(Array.from({ length: 6 }, () => done(send(operation))));
    const once = await grew(start);
    assert.deepEqual([once.orders, once.payments, once.numbers], [1, 1, 1]);
    assert.equal(new Set(replies.map((r) => r.orderNumber)).size, 1);
    assert.equal((await done(send(operation))).orderNumber, replies[0].orderNumber);
    assert.deepEqual(await grew(start), once);
  });

  test("a live sale whose answer was lost is the same sale when the device sends it later", async () => {
    const operation = taken(1, 500);
    const live = await submitSale(cashier, operation.sale);
    const start = await counts();
    assert.deepEqual((await done(send(operation))).orderIds, live.orderIds);
    assert.deepEqual(Object.values(await grew(start)).filter(Boolean), []);
  });

  test("part payment, and cash against an order that was already on the server", async () => {
    const part = await done(send(taken(2, 400)));
    assert.equal((await getSlip(cashier, part.orderIds)).balance, 600);
    await done(send(taken(0, 600, { total: 600, sale: { draft: null, orderIds: part.orderIds } })));
    assert.equal((await getSlip(cashier, part.orderIds)).balance, 0);
  });

  test("a bill paid meanwhile is held back: the cash is never added twice", async () => {
    const { orderIds } = await submitSale(cashier, sale({ draft: draft(1) }));
    const offline = taken(0, 500, { total: 500, sale: { draft: null, orderIds } });
    await submitSale(owner, sale({ orderIds, tenders: cash(500) }));
    const start = await counts();
    assert.equal((await review(send(offline))).problem, "ALREADY_PAID");
    assert.deepEqual(Object.values(await grew(start)).filter(Boolean), []);
    const waiting = await offlineOverview(owner);
    assert.ok(waiting.waiting.cash >= 500);
    await assert.rejects(discardOfflineSale(cashier, { action: "discard", operation: { ...offline, cash: 500 }, reason: "guest paid twice" }), /manager or the owner/);
    const gone = await discardOfflineSale(owner, { action: "discard", operation: { ...offline, cash: 500 }, reason: "Money given back" });
    assert.equal(gone.status, "DISCARDED");
    assert.equal((await send(offline)).status, "DISCARDED");
    assert.deepEqual(Object.values(await grew(start)).filter(Boolean), []);
  });

  test("a cancelled order is held back", async () => {
    const { orderIds } = await submitSale(cashier, sale({ draft: draft(1) }));
    await cancelOrder(owner, orderIds[0]);
    await review(send(taken(0, 500, { total: 500, sale: { draft: null, orderIds } })));
  });

  test("a changed price is never charged quietly; a supervisor picks the price, with the extra cash explained", async () => {
    await prisma.menuItem.update({ where: { id: burger }, data: { basePrice: 450 } });
    try {
      const first = taken(2, 1000), second = taken(2, 1000), third = taken(2, 1000);
      const problem = await review(send(first));
      assert.equal(problem.problem, "PRICE_CHANGED");
      assert.deepEqual([(problem.facts as { was: number }).was, (problem.facts as { now: number }).now], [1000, 900]);
      await assert.rejects(send(first, { prices: "AS_SOLD", extra: "RETURNED", reason: "agreed" }), /manager or the owner/);

      const asSold = await done(send(first, { prices: "AS_SOLD", extra: "RETURNED", reason: "Guest agreed to it" }, owner));
      assert.equal((await getSlip(owner, asSold.orderIds)).total, 1000);
      await review(send(second));
      const current = await done(send(second, { prices: "CURRENT", extra: "RETURNED", reason: "New menu" }, owner));
      const slip = await getSlip(owner, current.orderIds);
      assert.deepEqual([slip.total, slip.balance, slip.tip], [900, 0, 0]);
      const tipped = await done(send(third, { prices: "CURRENT", extra: "TIP", reason: "Guest left it" }, owner));
      assert.equal((await getSlip(owner, tipped.orderIds)).tip, 100);

      const start = await counts();
      await Promise.all([1, 2, 3].map(() => send(first, { prices: "CURRENT", extra: "TIP", reason: "Again" }, owner)));
      assert.deepEqual(Object.values(await grew(start)).filter(Boolean), []);
      assert.equal((await getSlip(owner, asSold.orderIds)).total, 1000);
      const row = await prisma.offlineSale.findUniqueOrThrow({ where: { restaurantId_id: { restaurantId, id: first.id } } });
      assert.equal(row.decidedByName, "OWNER");
    } finally {
      await prisma.menuItem.update({ where: { id: burger }, data: { basePrice: 500 } });
    }
  });

  test("a dish that is sold out now is held back, and can be accepted because it was already served", async () => {
    await prisma.menuItem.update({ where: { id: burger }, data: { isAvailable: false } });
    try {
      const operation = taken(1, 500);
      await review(send(operation));
      const reply = await done(send(operation, { prices: "AS_SOLD", extra: "RETURNED", reason: "Already eaten" }, owner));
      assert.equal((await getSlip(owner, reply.orderIds)).total, 500);
    } finally {
      await prisma.menuItem.update({ where: { id: burger }, data: { isAvailable: true } });
    }
  });

  test("guests who sat down later never get the bill of the guests before them", async () => {
    const operation = taken(1, 0, { minutesAgo: 30, draft: { orderType: "DINE_IN", tableId } });
    await submitSale(owner, sale({ draft: draft(1, { orderType: "DINE_IN", tableId }) }));
    assert.equal((await review(send(operation))).problem, "TABLE_CHANGED");
    const reply = await done(send(operation, { prices: "AS_SOLD", extra: "RETURNED", reason: "Earlier guests" }, owner));
    const order = await prisma.order.findUniqueOrThrow({ where: { id: reply.orderIds[0] } });
    assert.equal(order.diningSessionId, null);
  });

  test("cash of a closed shift waits for a supervisor, and the closed shift stays as it was counted", async () => {
    await prisma.cashSession.create({ data: { restaurantId, cashierId: cashier.userId, cashierName: "CASHIER", openingFloat: 0, openedAt: new Date(Date.now() - 60 * MINUTE), closedAt: new Date(Date.now() - 10 * MINUTE), expected: 100, counted: 100 } });
    const shift = () => prisma.cashSession.findFirstOrThrow({ where: { restaurantId } });
    const closed = await shift();
    const operation = taken(1, 500, { minutesAgo: 20 });
    assert.equal((await review(send(operation))).problem, "SHIFT_CLOSED");
    const unpaid = await done(send(taken(1, 0, { minutesAgo: 20 })));
    assert.equal((await getSlip(owner, unpaid.orderIds)).balance, 500, "an order without cash does not touch the drawer");
    const reply = await done(send(operation, { prices: "AS_SOLD", extra: "RETURNED", reason: "Cash was kept apart" }, owner));
    assert.deepEqual(await shift(), closed);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: reply.orderIds[0] } });
    assert.ok(payment.createdAt > closed.closedAt!);
    await prisma.cashSession.deleteMany({ where: { restaurantId } });
  });

  test("a very old sale waits, and a wrong device clock is corrected", async () => {
    assert.equal((await review(send(taken(1, 500, { minutesAgo: 80 * 60 })))).problem, "TOO_OLD");
    const operation = taken(1, 500, { minutesAgo: 5 });
    const shifted = (iso: string) => new Date(Date.parse(iso) + 400 * 24 * 60 * MINUTE).toISOString();
    await done(send({ ...operation, takenAt: shifted(operation.takenAt), sentAt: shifted(operation.sentAt) }));
    const row = await prisma.offlineSale.findUniqueOrThrow({ where: { restaurantId_id: { restaurantId, id: operation.id } } });
    assert.ok(Math.abs(row.takenAt.getTime() - Date.parse(operation.takenAt)) < MINUTE);
  });

  test("only its own restaurant, and only its cashier or a supervisor, may send it", async () => {
    const operation = taken(1, 500);
    await assert.rejects(send(operation, undefined, stranger), /another restaurant/);
    await assert.rejects(send(operation, undefined, waiter), /taken by someone else|permission/i);
    const reply = await done(send(operation, undefined, owner));
    const row = await prisma.offlineSale.findUniqueOrThrow({ where: { restaurantId_id: { restaurantId, id: operation.id } } });
    assert.deepEqual([row.takenById, row.takenByName, row.sentById], [cashier.userId, "CASHIER", owner.userId]);
    assert.equal((await getSlip(owner, reply.orderIds)).cashier, "CASHIER");
    const mine = await offlineOverview(waiter);
    assert.equal(mine.rows.length, 0);
    assert.equal((await offlineOverview(stranger)).rows.length, 0);
  });

  test("the drawer that is open now counts the cash exactly once", async () => {
    await drawerResource.actions!.open.run(owner, { openingFloat: 100 });
    const operation = taken(1, 500, { minutesAgo: 0 });
    await Promise.all([1, 2, 3].map(() => done(send(operation))));
    const { open } = (await drawerResource.read(owner, {} as never)) as { open: { expected: number } };
    assert.equal(open.expected, 600);
    assert.equal(trialBalance(await balances(restaurantId)).balanced, true);
  });
});

describe("a guest whose answer got lost", () => {
  const nobody = () => undefined;
  const earlierIn = async (sending: Promise<unknown>) => {
    const error = await sending.then(() => assert.fail("a second order was made"), (e) => e as AppError);
    assert.deepEqual([error.statusCode, error.code], [409, "EARLIER_ORDER_ARRIVED"]);
    return error.details as EarlierOrder;
  };

  test("at the table: the same cart is the same order, and a changed cart first hears about the order that arrived", async () => {
    const { qrCodeToken } = await prisma.table.findUniqueOrThrow({ where: { id: tableId } });
    const { slug } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId } });
    const place = (body: object) => placeGuestOrder(slug, qrCodeToken, guestOrderSchema.parse({ guestName: "Sana", ...body }), nobody);
    const lost = { requestId: randomUUID(), items: [{ menuItemId: burger, quantity: 2 }] };
    const before = await counts();
    const first = await place(lost);
    assert.equal((await place(lost)).order.id, first.order.id);
    const cart = [{ menuItemId: burger, quantity: 3, modifierIds: [] }];
    const next = { requestId: randomUUID(), items: cart };
    const earlier = await earlierIn(place({ ...next, unconfirmedIds: [lost.requestId] }));
    assert.equal(earlier.orderNumber, first.order.orderNumber);
    assert.deepEqual(withoutOrdered(cart, earlier.items).map((l) => l.quantity), [1]);
    assert.deepEqual([(await grew(before)).orders, (await grew(before)).numbers], [1, 1]);
    const never = await place({ ...next, items: [{ menuItemId: burger, quantity: 1 }], unconfirmedIds: [randomUUID()] });
    assert.notEqual(never.order.id, first.order.id);
    assert.equal((await grew(before)).orders, 2);
  });

  test("for delivery: the same protection, and another restaurant's order is never revealed", async () => {
    const { slug } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId } });
    const place = (body: object) => createPublicDeliveryOrder(slug, createPublicDeliveryOrderSchema.parse({ customerName: "Sana", customerPhone: "03001234567", houseNumber: "1", street: "Main", area: "Model Town", city: "Gujrat", ...body }), nobody);
    const lost = { requestId: randomUUID(), items: [{ menuItemId: burger, quantity: 1 }] };
    const first = await place(lost);
    assert.match(first.orderNumber, /^ORD-[1-9]\d{5}$/);
    assert.equal((await place(lost)).orderId, first.orderId);
    const earlier = await earlierIn(place({ ...lost, requestId: randomUUID(), unconfirmedIds: [lost.requestId] }));
    assert.equal(earlier.orderNumber, first.orderNumber);
    await prisma.order.update({ where: { id: first.orderId }, data: { status: "CANCELLED" } });
    assert.notEqual((await place({ ...lost, requestId: randomUUID(), unconfirmedIds: [lost.requestId] })).orderId, first.orderId, "a cancelled order does not stand in the way");
  });
});
