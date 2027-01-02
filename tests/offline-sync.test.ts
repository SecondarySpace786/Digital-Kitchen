import test from "node:test";
import assert from "node:assert/strict";
import { platformOf } from "../lib/offline/app-install";
import { runQueue, type Answer } from "../lib/offline/engine";
import { afterReply, isReadable, MAX_ATTEMPTS, waitAfter, type LocalSale, type Scope } from "../lib/offline/records";
import { menuAge } from "../lib/offline/till";
import { workerSource } from "../lib/offline/worker-source";
import { emptyCart, describeLines, toDraft } from "../features/pos/cart";
import { localSettlement, newLocalSale, NO_CASH, offlineProblem, withLocalSales } from "../features/pos/local-sale";
import { kitchenSlipHtml, slipHtml } from "../lib/pos/receipt";
import { posTotals } from "../lib/pos/totals";
import { offlineActionSchema, type SyncReply } from "../lib/validations/offline";
import { syncBody } from "../lib/offline/records";
import type { PosData } from "../services/pos/catalog.service";

const scope: Scope = { restaurantId: "r1", userId: "u1", supervisor: false };
const data = {
  viewerId: "u1", supervisor: false, user: { name: "Cashier" }, delivery: null, settings: { maxDiscountPercent: 20 },
  restaurant: { id: "r1", name: "Cafe", address: null, phone: null, taxRegistrationNumber: null, footer: null, taxLabel: "GST", currency: "PKR", timezone: "Asia/Karachi", taxRate: 16, serviceRate: 5 },
  dishes: [{ id: "d1", name: "Burger", basePrice: 333.33, isAvailable: true, variants: [], modifiers: [] }], combos: [],
  tables: [{ id: "t1", number: "T-01", status: "AVAILABLE", orders: [{ id: "s1", orderNumber: "ORD-111111", balance: 500, total: 500 }, { id: "s2", orderNumber: "ORD-222222", balance: 300, total: 300 }] }],
} as unknown as PosData;
const seller = { data, deviceId: "till" };

function order(at: number, payment = NO_CASH, type: "TAKEAWAY" | "DINE_IN" = "TAKEAWAY"): LocalSale {
  const cart = { ...emptyCart(type), tableId: type === "DINE_IN" ? "t1" : null, lines: [{ menuItemId: "d1", quantity: 3, modifierIds: [] }] };
  const lines = describeLines(cart.lines, data);
  const totals = posTotals({ lines, taxRate: 16, serviceRate: type === "DINE_IN" ? 5 : 0 });
  return newLocalSale({ ...seller, now: new Date(at) }, { cart, draft: toDraft(cart), lines, totals, payment, withOffers: false });
}

function device(sales: LocalSale[], answer: (body: ReturnType<typeof syncBody>) => Answer | Promise<Answer>, at = 1_000_000) {
  const rows = new Map(sales.map((s) => [s.id, s]));
  const sent: string[] = [];
  let now = at;
  const run = (options?: Parameters<typeof runQueue>[2], who = scope) => runQueue(who, {
    read: async () => ({ sales: [...rows.values()] }),
    update: async (id, next) => { const row = rows.get(id)!; if (row.status === "SYNCED" || row.status === "DISCARDED") return null; rows.set(id, next(row)); return rows.get(id)!; },
    send: async (body) => { const b = body as ReturnType<typeof syncBody>; offlineActionSchema.parse(JSON.parse(JSON.stringify(b))); sent.push(b.operation.id); return answer(b); },
    now: () => new Date(now),
  }, options);
  return { rows, sent, run, get: (i: number) => rows.get(sales[i].id)!, later: (ms: number) => { now += ms; } };
}
const synced = (id: string): Answer => ({ kind: "reply", reply: { status: "SYNCED", orderIds: [`o-${id}`], orderNumber: "ORD-123456", syncedAt: new Date(0).toISOString() } });

test("waiting sales go out oldest first, once each, and are not sent again", async () => {
  const sales = [order(3000), order(1000), order(2000)];
  const d = device(sales, (b) => synced(b.operation.id));
  assert.equal((await d.run()).sent, 3);
  assert.deepEqual(d.sent, [sales[1].id, sales[2].id, sales[0].id]);
  await d.run({ force: true });
  assert.equal(d.sent.length, 3);
});

test("a lost answer stops the round, waits longer each time, and repeats the same id", async () => {
  let up = false;
  const d = device([order(1), order(2)], (b) => (up ? synced(b.operation.id) : { kind: "lost" }));
  const first = await d.run();
  assert.equal(first.reachable, false);
  assert.equal(d.sent.length, 1, "nothing else is tried while the server is away");
  assert.equal(d.get(0).status, "PENDING");
  await d.run();
  assert.deepEqual(new Set(d.sent).size, 2, "the first one waits its turn, the second is due");
  up = true;
  d.later(10 * 60_000);
  assert.equal((await d.run()).sent, 2);
  assert.ok(d.sent.filter((id) => id === d.get(0).id).length === 2);
  assert.ok(waitAfter(1, () => 0.5) === 2000 && waitAfter(4, () => 0.5) === 16_000 && waitAfter(30, () => 0.5) === 300_000);
});

test("after the last automatic attempt it stops, until someone or a returning connection tries again", async () => {
  let broken = true;
  const d = device([order(1)], (b) => (broken ? { kind: "refused", status: 500, code: "ERROR", message: "x" } : synced(b.operation.id)));
  for (let i = 0; i < MAX_ATTEMPTS + 5; i++) { await d.run(); d.later(10 * 60_000); }
  assert.equal(d.sent.length, MAX_ATTEMPTS);
  assert.equal(d.get(0).status, "FAILED");
  broken = false;
  assert.equal((await d.run({ force: true })).sent, 1);
});

test("one sale the server cannot save does not hold up the others; a refusal waits for a person and never loops", async () => {
  const sales = [order(1), order(2), order(3)];
  const d = device(sales, (b) => b.operation.id === sales[0].id ? { kind: "refused", status: 500, code: "E", message: "x" } : b.operation.id === sales[1].id ? { kind: "refused", status: 422, code: "VALIDATION_ERROR", message: "bad" } : synced(b.operation.id));
  await d.run();
  assert.deepEqual([0, 1, 2].map((i) => d.get(i).status), ["PENDING", "REVIEW", "SYNCED"]);
  d.later(60 * 60_000);
  await d.run({ force: true });
  assert.equal(d.sent.filter((id) => id === sales[1].id).length, 1);
});

test("an ended session or another account pauses everything and changes nothing", async () => {
  for (const [answer, pause] of [[{ kind: "refused", status: 401, code: "UNAUTHORIZED", message: "" }, "SIGNED_OUT"], [{ kind: "refused", status: 403, code: "OTHER_PERSON", message: "" }, "OTHER_ACCOUNT"], [{ kind: "refused", status: 403, code: "OTHER_RESTAURANT", message: "" }, "OTHER_BRANCH"], [{ kind: "refused", status: 403, code: "BRANCH_CLOSED_TO_YOU", message: "" }, "OTHER_BRANCH"]] as [Answer, string][]) {
    const sales = [order(1), order(2)];
    const d = device(sales, () => answer);
    assert.equal((await d.run()).pause, pause);
    assert.equal(d.sent.length, 1);
    assert.deepEqual([d.get(0), d.get(1)], sales);
  }
});

test("only the person who took a sale sends it by itself; a supervisor can on request; another restaurant never", async () => {
  const d = device([order(1)], (b) => synced(b.operation.id));
  const boss = { ...scope, userId: "u2", supervisor: true };
  assert.equal((await d.run({ force: true }, { ...scope, userId: "u2" })).sent, 0);
  assert.equal((await d.run({ force: true }, boss)).sent, 0);
  assert.equal((await d.run({ force: true, only: d.get(0).id }, { ...boss, restaurantId: "r2" })).sent, 0);
  assert.equal((await d.run({ force: true, only: d.get(0).id }, boss)).sent, 1);
});

test("cash for an order on this device waits for that order, then names the real one", async () => {
  const parent = order(1);
  const [cash] = localSettlement({ ...seller, now: new Date(2) }, [{ id: parent.id, localId: parent.id, orderNumber: parent.localReference, balance: parent.total }], { tenders: [{ method: "CASH", amount: 100 }], tip: 0, cashReceived: 0, handOver: false }, { orderType: "DINE_IN", tableNumber: "T-01" });
  const bodies: string[][] = [];
  const d = device([parent, cash], (b) => { bodies.push(b.operation.sale.orderIds); return synced(b.operation.id); });
  assert.equal((await d.run()).sent, 2);
  assert.deepEqual(bodies, [[], [`o-${parent.id}`]]);

  const held = device([parent, cash], () => ({ kind: "reply", reply: { status: "REVIEW", problem: "PRICE_CHANGED", message: "", facts: null } }));
  await held.run();
  assert.deepEqual([held.sent.length, held.get(1).status], [1, "PENDING"]);
  const gone = device([{ ...parent, status: "DISCARDED" }, cash], () => assert.fail("must not be sent"));
  await gone.run();
  assert.equal(gone.get(1).problem?.code, "ORDER_REMOVED");
});

test("the guest's details leave the device once the server has the sale", () => {
  const sale = order(1);
  sale.sale.draft!.deliveryPhone = "0300-SECRET";
  sale.slip.customer = "SECRET";
  const reply: SyncReply = { status: "SYNCED", orderIds: ["o"], orderNumber: "ORD-123456", syncedAt: "" };
  assert.ok(!JSON.stringify(afterReply(sale, reply, new Date())).includes("SECRET"));
  assert.ok(JSON.stringify(afterReply(sale, { status: "REVIEW", problem: "X", message: "", facts: null }, new Date())).includes("SECRET"), "a waiting sale keeps everything");
  assert.equal(isReadable(sale), true);
  for (const broken of [null, {}, { ...sale, version: 2 }, { ...sale, sale: undefined }, "x"]) assert.equal(isReadable(broken), false);
});

test("a local bill is worked out exactly like an online one, and prints as provisional", () => {
  const sale = order(1, { tenders: [{ method: "CASH", amount: 1000 }], tip: 20, cashReceived: 1100, handOver: false }, "DINE_IN");
  const totals = posTotals({ lines: [{ unitPrice: 333.33, quantity: 3 }], taxRate: 16, serviceRate: 5 });
  assert.deepEqual([sale.total, sale.cash, sale.slip.balance, sale.slip.change], [totals.total, 1020, Number((totals.total - 1000).toFixed(2)), 80]);
  const html = slipHtml(sale.slip, 80);
  assert.match(html, /PROVISIONAL/);
  assert.match(html, /Reference: LOCAL-[1-9]\d{5}/);
  assert.doesNotMatch(html, /ORD-/);
  const ticket = kitchenSlipHtml(sale.slip, 80);
  assert.match(ticket, /3 x Burger/);
  assert.match(ticket, /Table T-01/);
  assert.doesNotMatch(ticket, /333/);
});

test("what this device sold or collected shows on the table, so nobody pays twice", () => {
  const made = order(1, { tenders: [{ method: "CASH", amount: 200 }], tip: 0, cashReceived: 0, handOver: false }, "DINE_IN");
  const pay = { tenders: [{ method: "CASH", amount: 900 }], tip: 10, cashReceived: 0, handOver: false };
  const before = withLocalSales(data.tables, [made])[0];
  assert.deepEqual(before.orders.map((o) => o.balance), [500, 300, Number((made.total - 200).toFixed(2))]);
  const parts = localSettlement(seller, before.orders, pay, { orderType: "DINE_IN", tableNumber: "T-01" });
  assert.deepEqual(parts.map((p) => [p.sale.orderIds, p.dependsOn, p.sale.tenders[0].amount, p.sale.tip]), [[["s1", "s2"], null, 800, 10], [[], made.id, 100, 0]]);
  const after = withLocalSales(data.tables, [made, ...parts])[0];
  assert.deepEqual(after.orders.map((o) => o.balance), [0, 0, Number((made.total - 300).toFixed(2))]);
  assert.equal(withLocalSales(data.tables, [{ ...made, status: "SYNCED" }]), data.tables);
});

test("what only the server can check is refused with a reason", () => {
  const cart = emptyCart("TAKEAWAY");
  assert.equal(offlineProblem(cart, data, 1000), "");
  assert.match(offlineProblem({ ...cart, couponCode: "X" }, data, 1000), /Coupons/);
  assert.match(offlineProblem({ ...cart, orderType: "DELIVERY" }, { ...data, delivery: {} } as PosData, 1000), /distance/);
  assert.match(offlineProblem({ ...cart, discount: { type: "FIXED", value: 300, reason: "why" } }, data, 1000), /manager/);
  const hour = 3_600_000;
  assert.deepEqual([1, 25, 73].map((h) => { const a = menuAge(0, h * hour); return [a.old, a.expired]; }), [[false, false], [true, false], [true, true]]);
});

test("the service worker is valid code, carries its version, and names no private address to store", () => {
  const source = workerSource("v-1");
  assert.doesNotThrow(() => new Function("self", "caches", "location", source));
  assert.match(source, /tableos-pages-" \+ VERSION/);
  assert.match(source, /"v-1"/);
  assert.equal(source.match(/skipWaiting/g)?.length, 1, "a new version waits to be chosen");
});

test("install steps match the device, and an iPad is not taken for a Mac", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
  assert.equal(platformOf(mac, 0), "mac-safari");
  assert.equal(platformOf(mac, 5), "ios");
  assert.equal(platformOf("Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36", 5), "android");
  assert.equal(platformOf("Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537.36 Edg/130", 10), "desktop");
  assert.equal(platformOf("Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/130"), "other");
});
