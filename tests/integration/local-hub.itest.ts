import { actor, cash, Cloud, endWorlds, HubProcess, makeSale, TestDevice, until, world, type World } from "./hub-world";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { localSettlement } from "@/features/pos/local-sale";
import { createAuthority } from "@/local-hub/certificate";
import { trialBalance } from "@/lib/finance/statements";
import { newsBetween } from "@/lib/local-hub/board";
import { HubError } from "@/lib/local-hub/client";
import type { BoardOrder } from "@/lib/local-hub/model";
import { syncBody, type LocalSale } from "@/lib/offline/records";
import { prisma } from "@/lib/prisma";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { createHubCode, removeHub } from "@/services/local-hub/identity.service";
import { decideOperation } from "@/services/local-hub/operations.service";
import { assertReachableForOnlineOrders, delayedOrders, outageOf, saveOutageSettings } from "@/services/local-hub/outage.service";
import { hubOverview } from "@/services/local-hub/overview.service";
import { syncOfflineSale } from "@/services/offline/offline-sale.service";
import type { PosData } from "@/services/pos/catalog.service";
import { cancelOrder } from "@/services/pos/sale.service";

const cloud = new Cloud();
const hub = new HubProcess();
const devices: TestDevice[] = [];
let a: World, b: World, till: TestDevice, till2: TestDevice, waiter: TestDevice, grill: TestDevice, bar: TestDevice, manager: TestDevice;

const device = (userId: string | null, options?: ConstructorParameters<typeof TestDevice>[3]) => { const d = new TestDevice(hub, cloud.url, userId, options); devices.push(d); return d; };
let outageEnd = new Date();
const menus = new Map<TestDevice, PosData>();

const newSale = (from: TestDevice, items: { dish: "burger" | "juice"; quantity: number }[], extra: { table?: string; pay?: number } = {}) => makeSale(a, menus.get(from)!, from.key.deviceId, items, extra);
const sell = (from: TestDevice, sale: LocalSale, extra: { tableVersion?: number; sameParty?: boolean } = {}) => from.link.request("sell", { sale, sentAt: new Date().toISOString(), ...extra });
const payFor = (from: TestDevice, order: BoardOrder, amount: number) => localSettlement({ data: menus.get(from)!, deviceId: from.key.deviceId }, [{ id: order.id, orderNumber: order.localReference ?? "", balance: amount, localId: order.cloudId ? undefined : order.id }], cash(amount), { orderType: order.orderType, tableNumber: order.tableNumber })[0];
const find = (d: TestDevice, id: string) => d.board?.orders.find((o) => o.id === id);
const sees = (d: TestDevice, id: string, test: (o: BoardOrder) => boolean = () => true) => until(() => { const o = find(d, id); return o && test(o) ? o : null; }, `order ${id} on a device`);
const move = (d: TestDevice, orderId: string, status: "PREPARING" | "READY" | "SERVED" | "CANCELLED", op = randomUUID()) => d.link.request("order.move", { op, orderId, status });
const refusedWith = (code: string) => (error: unknown) => error instanceof HubError && error.code === code;
const settled = () => until(async () => { const s = await hub.sync(); return s.state === "ONLINE" && !s.pending ? s : null; }, "everything to reach the cloud", 30_000);
const totals = async (restaurantId: string) => ({
  orders: await prisma.order.count({ where: { restaurantId } }), payments: await prisma.payment.count({ where: { restaurantId, status: "SUCCEEDED" } }),
  paid: Number((await prisma.payment.aggregate({ where: { restaurantId, status: "SUCCEEDED" }, _sum: { amount: true } }))._sum.amount ?? 0),
  used: Number((await prisma.stockMovement.aggregate({ where: { restaurantId, type: "CONSUMPTION" }, _sum: { quantity: true } }))._sum.quantity ?? 0),
});

before(async () => {
  await cloud.start();
  [a, b] = [await world("hub-a"), await world("hub-b")];
  await hub.start();
  await hub.pair(cloud, a.owner);
  await until(async () => (await hub.ask<{ stations: unknown[] }>("state")).stations.length, "the Hub to get the menu");
  manager = await device(a.owner.userId).join("Office", "MANAGER");
  await manager.ready();
  const code = async (type: "COUNTER" | "KITCHEN" | "WAITER", role: "CASHIER" | "KITCHEN" | "WAITER", userId: string | null, stationIds: string[] = []) => (await manager.link.request("code.create", { type, role, userId, stationIds })).code;
  till = await device(a.people.CASHIER).join("Front till", "COUNTER", await code("COUNTER", "CASHIER", a.people.CASHIER));
  till2 = await device(a.people.CASHIER2).join("Second till", "COUNTER", await code("COUNTER", "CASHIER", a.people.CASHIER2));
  waiter = await device(a.people.WAITER).join("Waiter phone", "WAITER", await code("WAITER", "WAITER", a.people.WAITER));
  grill = await device(null).join("Grill screen", "KITCHEN", await code("KITCHEN", "KITCHEN", null, [a.grill]));
  bar = await device(null).join("Bar screen", "KITCHEN", await code("KITCHEN", "KITCHEN", null, [a.bar]));
  for (const d of [till, till2]) menus.set(d, (await d.link.request("setup", {})).setup!.till);
});

after(async () => {
  for (const d of devices) d.close();
  await hub.remove();
  cloud.stop();
  await endWorlds([a, b]);
});

describe("access", () => {
  test("a device that does not trust the Hub's certificate gets no connection", async () => {
    const wrong = device(a.people.CASHIER, { ca: createAuthority("Fake").cert });
    wrong.link.start({ hubId: hub.hubId, addresses: ["127.0.0.1"], port: hub.port });
    await until(() => wrong.state.phase === "UNREACHABLE", "the refusal");
    wrong.close();
  });
  test("a web page from another address gets no connection", async () => {
    const wrong = device(a.people.CASHIER, { origin: "https://evil.example" });
    wrong.link.start({ hubId: hub.hubId, addresses: ["127.0.0.1"], port: hub.port });
    await until(() => wrong.state.phase === "UNREACHABLE", "the refusal");
    wrong.close();
  });
  test("being on the same network is not enough: no code, no sign-in, no access", async () => {
    const stranger = device(null);
    await stranger.open();
    assert.equal(stranger.state.phase, "UNPAIRED");
    await assert.rejects(stranger.link.pair({ name: "Stranger", type: "KITCHEN" }), refusedWith("CODE_NEEDED"));
    await assert.rejects(stranger.link.pair({ name: "Stranger", type: "KITCHEN", code: "AAAA-AAAA" }), refusedWith("WRONG_CODE"));
    stranger.close();
  });
  test("a code works once, and only the newest one works", async () => {
    const ask = () => manager.link.request("code.create", { type: "KITCHEN", role: "KITCHEN", userId: null });
    const old = (await ask()).code, fresh = (await ask()).code;
    const one = device(null), two = device(null);
    await one.open(); await two.open();
    await assert.rejects(one.link.pair({ name: "Spare", type: "KITCHEN", code: old }), refusedWith("WRONG_CODE"));
    await one.link.pair({ name: "Spare", type: "KITCHEN", code: fresh });
    await one.ready();
    await assert.rejects(two.link.pair({ name: "Spare", type: "KITCHEN", code: fresh }), refusedWith("WRONG_CODE"));
    await manager.link.request("device.update", { deviceId: one.key.deviceId, action: "revoke" });
    await until(() => one.state.phase === "REVOKED", "the device to be thrown out");
    await assert.rejects(one.link.request("board", {}), refusedWith("UNREACHABLE"));
    one.close(); two.close();
  });
  test("staff without a code wait for a manager's approval", async () => {
    const phone = await device(a.people.WAITER).join("Own phone", "WAITER");
    assert.equal(phone.state.phase, "PENDING");
    assert.equal(phone.state.board, null);
    await manager.link.request("device.update", { deviceId: phone.key.deviceId, action: "approve" });
    await phone.ready();
    phone.close();
  });
  test("a kitchen screen cannot sell, pair devices or see money", async () => {
    await assert.rejects(grill.link.request("code.create", { type: "OTHER", role: "WAITER" }), refusedWith("FORBIDDEN"));
    await assert.rejects(sell(grill, newSale(till, [{ dish: "burger", quantity: 1 }])), refusedWith("NO_PERSON"));
  });
});

describe("the restaurant without internet", () => {
  before(() => { cloud.online = false; });
  after(async () => { outageEnd = new Date(); cloud.online = true; await settled(); });

  test("an order reaches the kitchen, is cooked by two stations, is announced to the waiter and is served", async () => {
    const sale = newSale(till, [{ dish: "burger", quantity: 2 }, { dish: "juice", quantity: 1 }], { table: "T-01" });
    const state = await sell(till, sale);
    assert.equal(state.status, "ACCEPTED");
    const [atGrill, atBar] = await Promise.all([sees(grill, sale.id), sees(bar, sale.id)]);
    assert.deepEqual([atGrill.items.map((i) => i.name), atBar.items.map((i) => i.name)], [["Burger"], ["Juice"]]);
    assert.equal(atGrill.total, 0, "a kitchen screen gets no amounts");
    assert.equal(atGrill.localReference, sale.localReference, "the same number on every device");
    assert.deepEqual(find(till, sale.id)!.received, {}, "nobody claims that the kitchen has it yet");
    await grill.link.request("order.received", { orderIds: [sale.id] });
    await sees(till, sale.id, (o) => !!o.received[a.grill]);

    await move(grill, sale.id, "PREPARING");
    await move(bar, sale.id, "PREPARING");
    await move(bar, sale.id, "READY");
    const partly = await sees(waiter, sale.id, (o) => o.items.some((i) => i.status === "READY"));
    assert.equal(partly.status, "PREPARING", "one station alone does not make the order ready");
    const before = structuredClone(waiter.board);
    await move(grill, sale.id, "READY");
    await sees(waiter, sale.id, (o) => o.status === "READY");
    assert.deepEqual(newsBetween(before, waiter.board).map((n) => [n.kind, n.title]), [["ready", `Table T-01 · ${sale.localReference}`]]);
    await move(waiter, sale.id, "SERVED");
    await sees(till, sale.id, (o) => o.status === "SERVED");
    assert.equal(till.board.tables.find((t) => t.number === "T-01")!.status, "OCCUPIED");
  });

  test("the same action sent twice has one effect", async () => {
    const sale = newSale(till, [{ dish: "burger", quantity: 1 }]);
    await Promise.all([sell(till, sale), sell(till, sale)]);
    await sell(till, sale);
    await sees(grill, sale.id);
    const op = randomUUID();
    await move(grill, sale.id, "PREPARING", op);
    await move(grill, sale.id, "PREPARING", op);
    assert.equal(grill.events.filter((e) => e.type === "order.created" && e.orders?.[0]?.id === sale.id).length, 1);
    assert.equal(grill.events.filter((e) => e.type === "order.started" && e.orders?.[0]?.id === sale.id).length, 1);
  });

  test("two cashiers cannot collect the same bill twice", async () => {
    const sale = newSale(till, [{ dish: "burger", quantity: 2 }], { table: "T-02" });
    await sell(till, sale);
    const order = await sees(till2, sale.id);
    const results = await Promise.allSettled([sell(till, payFor(till, order, 1000)), sell(till2, payFor(till2, order, 1000))]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.ok(results.some((r) => r.status === "rejected" && refusedWith("ALREADY_PAID")(r.reason)));
    await sees(till2, sale.id, (o) => o.localPaid === 1000);
  });

  test("a table that was just given away needs a second look", async () => {
    const version = till2.board.tables.find((t) => t.number === "T-03")!.version;
    await sell(till, newSale(till, [{ dish: "juice", quantity: 1 }], { table: "T-03" }));
    const second = newSale(till2, [{ dish: "burger", quantity: 1 }], { table: "T-03" });
    await assert.rejects(sell(till2, second, { tableVersion: version }), refusedWith("TABLE_TAKEN"));
    assert.equal((await sell(till2, second, { tableVersion: version, sameParty: true })).status, "ACCEPTED");
  });

  test("a kitchen screen that was away gets its tickets when it returns", async () => {
    const before = structuredClone(grill.board);
    grill.link.stop();
    const sales = [1, 2, 3].map((quantity) => newSale(till, [{ dish: "burger", quantity }]));
    for (const sale of sales) await sell(till, sale);
    assert.ok(sales.every((s) => !find(till, s.id)!.received[a.grill]), "the till does not pretend that the kitchen has them");
    await grill.open();
    await grill.ready();
    assert.deepEqual(newsBetween(before, grill.board).filter((n) => n.kind === "ticket").map((n) => n.orderId).sort(), sales.map((s) => s.id).sort());
  });

  test("a power cut loses nothing that was confirmed, and devices come back by themselves", async () => {
    const sale = newSale(till, [{ dish: "burger", quantity: 1 }], { pay: 500 });
    await sell(till, sale);
    const waiting = (await hub.ask<{ status: { cloud: { pending: number; cash: number } } }>("state")).status.cloud;
    await hub.kill();
    await until(() => till.state.phase !== "READY", "the till to notice");
    await hub.start();
    await Promise.all([till.ready(), grill.ready(), waiter.ready()]);
    await sees(grill, sale.id);
    const now = (await hub.ask<{ status: { cloud: { pending: number; cash: number } } }>("state")).status.cloud;
    assert.deepEqual([now.pending, now.cash], [waiting.pending, waiting.cash]);
    assert.equal((await sell(till, sale)).status, "ACCEPTED", "asking again after the restart gives the first answer");
  });

  test("a call for a waiter and a table change reach the others", async () => {
    await till.link.request("request.create", { op: randomUUID(), tableId: a.tables["T-04"], kind: "BILL" });
    const request = await until(() => waiter.board.requests.find((r) => r.tableId === a.tables["T-04"]), "the call");
    await waiter.link.request("request.move", { op: randomUUID(), requestId: request.id, stage: "ACKNOWLEDGED" });
    await until(() => till.board.requests.find((r) => r.id === request.id)?.stage === "ACKNOWLEDGED", "the answer");
    await waiter.link.request("table.set", { op: randomUUID(), tableId: a.tables["T-05"], status: "OCCUPIED" });
    await until(() => till.board.tables.find((t) => t.number === "T-05")?.status === "OCCUPIED", "the table");
  });

  test("less is in stock on the Hub, and the menu follows", async () => {
    await manager.ready();
    const level = (await manager.link.request("setup", {})).stock.find((s) => s.id === a.chicken)!;
    assert.ok(level.available < 100_000);
  });
});

describe("back online", () => {
  test("everything from the outage is online once, with its original times and one public number", async () => {
    const state = await settled();
    assert.equal(state.review, 0, JSON.stringify(await prisma.localHubOperation.findMany({ where: { restaurantId: a.id, status: "REVIEW" }, select: { kind: true, problem: true, message: true } })));
    assert.equal(state.cash, 0);
    const sales = await prisma.offlineSale.findMany({ where: { restaurantId: a.id } });
    assert.ok(sales.length >= 10 && sales.every((s) => s.status === "SYNCED"));
    const orders = await prisma.order.findMany({ where: { restaurantId: a.id }, include: { items: true, table: true } });
    assert.ok(orders.every((o) => /^ORD-\d{6}$/.test(o.orderNumber)));
    const first = orders.find((o) => o.table?.number === "T-01")!;
    assert.equal(first.status, "SERVED");
    assert.ok(first.items.every((i) => i.readyAt && i.startedAt && i.readyAt < outageEnd), `kept the time in the kitchen: ${JSON.stringify(first.items.map((i) => [i.startedAt, i.readyAt]))}`);
    const paid = orders.filter((o) => o.table?.number === "T-02");
    assert.equal(paid.length, 1);
    assert.equal((await prisma.payment.aggregate({ where: { orderId: paid[0].id }, _sum: { amount: true } }))._sum.amount?.toString(), "1000");
    const board = await until(() => { const o = till.board.orders.find((x) => x.cloudId === first.id); return o?.orderNumber ? o : null; }, "the public number on the till");
    assert.equal(board.orderNumber, first.orderNumber);
  });

  test("a lost answer does not record anything twice", async () => {
    const before = await totals(a.id);
    cloud.loseAnswers = 1;
    const sale = newSale(till, [{ dish: "burger", quantity: 1 }], { pay: 500 });
    await sell(till, sale);
    await settled();
    const now = await totals(a.id);
    assert.deepEqual([now.orders - before.orders, now.payments - before.payments, now.paid - before.paid], [1, 1, 500]);
  });

  test("the device may send its own copy of a sale too: still one order", async () => {
    const before = await totals(a.id);
    const sale = newSale(till, [{ dish: "burger", quantity: 1 }], { pay: 500 });
    const own = syncOfflineSale(actor("CASHIER", a.people.CASHIER, a.id), syncBody(sale, [], new Date()));
    await Promise.all([sell(till, sale), own]);
    await settled();
    const now = await totals(a.id);
    assert.deepEqual([now.orders - before.orders, now.payments - before.payments], [1, 1]);
  });

  test("sold over the Hub or online: the same stock, revenue and books", async () => {
    await syncLedger(a.id);
    const start = await totals(a.id);
    const viaHub = newSale(till, [{ dish: "burger", quantity: 3 }], { pay: 1500 });
    await sell(till, viaHub);
    await grill.ready();
    await move(grill, viaHub.id, "PREPARING");
    await move(grill, viaHub.id, "READY");
    await settled();
    const between = await totals(a.id);
    const { submitSale } = await import("@/services/pos/sale.service");
    const { updateOrderStatus } = await import("@/services/operations.service");
    const online = newSale(till, [{ dish: "burger", quantity: 3 }], { pay: 1500 });
    const made = await submitSale(actor("CASHIER", a.people.CASHIER, a.id), { ...online.sale, action: "submit", requestId: online.id });
    for (const status of ["PREPARING", "READY"] as const) await updateOrderStatus(a.owner, made.orderIds[0], status);
    const end = await totals(a.id);
    const grown = (x: typeof start, y: typeof start) => Object.fromEntries(Object.keys(x).map((k) => [k, Math.round((y[k as "paid"] - x[k as "paid"]) * 100) / 100]));
    assert.deepEqual(grown(start, between), grown(between, end));
    assert.notEqual(grown(start, between).used, 0);
    await syncLedger(a.id);
    assert.equal(trialBalance(await balances(a.id)).balanced, true);
  });

  test("an order that is cancelled online while the kitchen cooks it goes to a manager", async () => {
    const sale = newSale(till, [{ dish: "burger", quantity: 1 }]);
    await sell(till, sale);
    await settled();
    const cloudId = find(till, sale.id)!.cloudId!;
    cloud.online = false;
    await hub.sync();
    await cancelOrder(a.owner, cloudId);
    await move(grill, sale.id, "PREPARING");
    cloud.online = true;
    const state = await settled();
    assert.equal(state.review, 1);
    const overview = await hubOverview(a.owner);
    assert.ok(overview.ready);
    assert.equal(overview.review[0].problem, "CANCELLED_ONLINE");
    await assert.rejects(decideOperation(actor("CASHIER", a.people.CASHIER, a.id), overview.review[0].id, { discard: "Not mine" }), /manager/);
    await decideOperation(a.owner, overview.review[0].id, { discard: "The dish was thrown away" });
    await hub.sync();
    await until(async () => !(await hub.sync()).review && !find(till, sale.id), "the order to leave the screens");
  });

  test("an online order during the outage is found again, with its own time, and the policy can pause new ones", async () => {
    await prisma.localHub.update({ where: { id: hub.hubId }, data: { lastSeenAt: new Date(Date.now() - 20 * 60_000) } });
    cloud.online = false;
    await prisma.order.create({ data: { restaurantId: a.id, orderNumber: "ORD-000001", orderType: "DELIVERY", status: "PENDING_APPROVAL", subtotal: 100, totalAmount: 100, createdAt: new Date(Date.now() - 10 * 60_000) } });
    await saveOutageSettings(a.owner, { outagePolicy: "PAUSE", outageMinutes: 5 });
    await until(async () => await outageOf(a.id), "the outage to be noticed", 20_000);
    await assert.rejects(assertReachableForOnlineOrders(a.id), /internet problem/);
    cloud.online = true;
    await hub.sync();
    assert.deepEqual((await delayedOrders(a.id, 5)).map((o) => o.orderNumber), ["ORD-000001"]);
    await until(() => till.board.orders.find((o) => o.orderNumber === "ORD-000001"), "the order on the till");
  });
});

describe("two restaurants and two Hubs", () => {
  test("the Hub holds nothing of the other restaurant, and refuses its staff", async () => {
    const stranger = device(null);
    stranger.pass = (await import("@/services/local-hub/identity.service")).passFor({ id: hub.hubId, tokenHash: "x".repeat(64) }, b.owner.userId).pass;
    stranger.link.start({ hubId: hub.hubId, addresses: ["127.0.0.1"], port: hub.port });
    await until(() => stranger.state.phase === "UNPAIRED", "the answer");
    await assert.rejects(stranger.link.pair({ name: "Other", type: "MANAGER" }), refusedWith("CODE_NEEDED"));
    stranger.close();
    const foreign = { ...newSale(till, [{ dish: "burger", quantity: 1 }]), restaurantId: b.id };
    await assert.rejects(sell(till, foreign), refusedWith("OTHER_RESTAURANT"));
    assert.equal((await totals(b.id)).orders, 0);
    const other = await hubOverview(b.owner);
    assert.ok(other.ready && !other.hub && !other.operations.length);
  });

  test("a second Hub takes over, and the first one may only hand in what it holds", async () => {
    cloud.online = false;
    const sale = newSale(till, [{ dish: "burger", quantity: 1 }], { pay: 500 });
    await sell(till, sale);
    const second = new HubProcess();
    cloud.online = true;
    try {
      await second.start();
      const { code } = await createHubCode(a.owner);
      await second.ask("pair", { url: cloud.url, code, name: "New Hub" });
      await until(async () => (await prisma.offlineSale.findUnique({ where: { restaurantId_id: { restaurantId: a.id, id: sale.id } } }))?.status === "SYNCED" || (await hub.sync(), false), "the last sale of the old Hub");
      await until(async () => (await hub.sync()).state === "REPLACED", "the old Hub to learn that it was replaced");
      assert.equal(await prisma.localHub.count({ where: { activeFor: a.id } }), 1);
      await removeHub(a.owner);
      await until(async () => (await second.sync()).state === "REFUSED", "the removed Hub to be refused");
    } finally { await second.remove(); }
  });
});
