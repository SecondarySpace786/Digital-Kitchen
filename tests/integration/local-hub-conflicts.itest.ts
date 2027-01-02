import { actor, cash, Cloud, endWorlds, HubProcess, makeSale, TestDevice, until, world, type World } from "./hub-world";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { after, before, test } from "node:test";
import { localSettlement } from "@/features/pos/local-sale";
import { trialBalance } from "@/lib/finance/statements";
import { syncBody, type LocalSale } from "@/lib/offline/records";
import { prisma } from "@/lib/prisma";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { decideOperation } from "@/services/local-hub/operations.service";
import { hubOverview } from "@/services/local-hub/overview.service";
import { syncOfflineSale } from "@/services/offline/offline-sale.service";
import { updateOrderStatus } from "@/services/operations.service";
import type { PosData } from "@/services/pos/catalog.service";
import { cancelOrder, submitSale } from "@/services/pos/sale.service";
import { freePort } from "./hub-world";

/** The restaurant and the cloud both went on while they could not hear each other. Who is right, and is the money still there? */

const cloud = new Cloud();
const hub = new HubProcess();
let a: World, menu: PosData, till: TestDevice, boss: TestDevice;
const sell = (sale: LocalSale) => till.link.request("sell", { sale, sentAt: new Date().toISOString() });
const TOTAL = 580;
/** One burger with its tax, as the till would add it up. */
const order = (isPaid = false) => Object.assign(makeSale(a, menu, till.key.deviceId, [{ dish: "burger", quantity: 1 }], { pay: isPaid ? TOTAL : undefined }), { total: TOTAL });
const settled = () => until(async () => { const s = await hub.sync(); return s.state === "ONLINE" && !s.pending ? s : null; }, "everything to reach the cloud", 40_000);
const cashFor = async (sale: LocalSale, amount: number) => { const open = await until(() => till.board.orders.find((o) => o.id === sale.id), "the order on the till"); return localSettlement({ data: menu, deviceId: till.key.deviceId }, [{ id: open.id, orderNumber: open.localReference ?? "", balance: amount, localId: open.cloudId ? undefined : open.id }], cash(amount), { orderType: open.orderType, tableNumber: open.tableNumber })[0]; };
const cloudIdOf = (sale: LocalSale) => until(() => till.board.orders.find((o) => o.id === sale.id)?.cloudId, "the order to be online");
const cashier = () => actor("CASHIER", a.people.CASHIER, a.id);
const paid = async (orderId: string) => (await prisma.payment.findMany({ where: { orderId, status: "SUCCEEDED" } })).reduce((sum, p) => sum + Number(p.amount), 0);
const waiting = async () => { const overview = await hubOverview(a.owner); assert.ok(overview.ready); return overview.review; };
const books = async () => {
  await syncLedger(a.id);
  const where = { restaurantId: a.id };
  const [order, payment, stock] = await Promise.all([
    prisma.order.aggregate({ where, _sum: { subtotal: true, taxAmount: true, serviceCharge: true, totalAmount: true } }), prisma.payment.aggregate({ where, _sum: { amount: true } }), prisma.stockMovement.aggregate({ where, _sum: { quantity: true } }),
  ]);
  const sums = (value: object) => Object.values(value).map(Number);
  const accounts = Object.fromEntries((await balances(a.id)).map((b) => [b.code, Number(b.debit) - Number(b.credit)]));
  return {
    accounts, orders: await prisma.order.count({ where }), payments: await prisma.payment.count({ where }),
    money: sums(order._sum), cash: sums(payment._sum), stock: sums(stock._sum),
  };
};
const grown = (x: Awaited<ReturnType<typeof books>>, y: typeof x) => {
  const less = (p: unknown, q: unknown): unknown => typeof q === "number" ? Math.round((q - ((p as number) ?? 0)) * 100) / 100 : Array.isArray(q) ? q.map((v, i) => less((p as number[])[i], v)) : Object.fromEntries(Object.entries(q as object).map(([k, v]) => [k, less((p as Record<string, unknown>)[k], v)]).filter(([, v]) => v !== 0));
  return less(x, y);
};

before(async () => {
  await cloud.start();
  a = await world("hub-conflict");
  await prisma.restaurant.update({ where: { id: a.id }, data: { taxRate: 16, serviceChargeRate: 5 } });
  await hub.start();
  await hub.pair(cloud, a.owner);
  await until(async () => (await hub.ask<{ stations: unknown[] }>("state")).stations.length, "the menu");
  boss = await new TestDevice(hub, cloud.url, a.owner.userId).join("Office", "MANAGER");
  await boss.ready();
  till = await new TestDevice(hub, cloud.url, a.people.CASHIER).join("Till", "COUNTER", (await boss.link.request("code.create", { type: "COUNTER", role: "CASHIER", userId: a.people.CASHIER, stationIds: [] })).code);
  menu = (await till.link.request("setup", {})).setup!.till;
});
after(async () => { till?.close(); boss?.close(); await hub.remove(); cloud.stop(); await endWorlds([a]); });

test("one sale by three routes: online, over the Hub, and kept by a device without any network", async () => {
  const total = 2 * 500 * 1.16;
  const routes: Record<string, (sale: LocalSale) => Promise<string>> = {
    online: async (sale) => (await submitSale(cashier(), { ...sale.sale, action: "submit", requestId: sale.id })).orderIds[0],
    hub: async (sale) => { cloud.online = false; await sell(sale); cloud.online = true; assert.equal((await settled()).review, 0); return cloudIdOf(sale); },
    device: async (sale) => { const reply = await syncOfflineSale(cashier(), syncBody(sale, [], new Date())); assert.equal(reply.status, "SYNCED", JSON.stringify(reply)); return (reply as { orderIds: string[] }).orderIds[0]; },
  };
  const effects: unknown[] = [];
  for (const take of Object.values(routes)) {
    const sale = makeSale(a, menu, till.key.deviceId, [{ dish: "burger", quantity: 2 }], { pay: total });
    sale.total = total;
    const start = await books();
    const id = await take(sale);
    for (const status of ["PREPARING", "READY", "COMPLETED"] as const) await updateOrderStatus(a.owner, id, status).catch(() => {});
    const saved = await prisma.order.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([Number(saved.subtotal), Number(saved.taxAmount), Number(saved.totalAmount), await paid(id)], [1000, 160, total, total]);
    effects.push(grown(start, await books()));
  }
  assert.deepEqual(effects[1], effects[0], "the Hub against online");
  assert.deepEqual(effects[2], effects[0], "the device against online");
  assert.equal(trialBalance(await balances(a.id)).balanced, true);
});

test("scenario A: a phone online and a till on the Hub move the same order", async () => {
  const sale = order();
  await sell(sale);
  await settled();
  const id = await cloudIdOf(sale);
  cloud.online = false;
  await boss.link.request("order.move", { op: randomUUID(), orderId: sale.id, status: "PREPARING" });
  for (const status of ["PREPARING", "READY", "SERVED"] as const) await updateOrderStatus(a.owner, id, status);
  await boss.link.request("order.move", { op: randomUUID(), orderId: sale.id, status: "READY" });
  cloud.online = true;
  assert.equal((await settled()).review, 0, "nobody is bothered with a step that is long past");
  assert.equal((await prisma.order.findUniqueOrThrow({ where: { id } })).status, "SERVED", "the newer state stays");
  await until(() => till.board.orders.find((o) => o.id === sale.id)?.status === "SERVED", "the Hub to follow");
});

test("the bill is paid online while the till takes cash for it: the cash waits for a manager and is counted once", async () => {
  const sale = order();
  await sell(sale);
  await settled();
  const id = await cloudIdOf(sale), total = Number((await prisma.order.findUniqueOrThrow({ where: { id } })).totalAmount);
  cloud.online = false;
  const mine = await cashFor(sale, total);
  await sell(mine);
  await submitSale(a.owner, { action: "submit", requestId: randomUUID(), orderIds: [id], handOver: false, tip: 0, tenders: [{ method: "CASH", amount: total }], cashReceived: total });
  cloud.online = true;
  const state = await settled();
  assert.deepEqual([state.review, state.cash], [1, total], "the provisional cash stays visible");
  assert.equal(await paid(id), total);
  const [entry] = await waiting();
  await decideOperation(a.owner, entry.id, { discard: "Given back to the guest" });
  assert.equal((await settled()).review, 0);
  assert.equal(await paid(id), total);
});

test("the order is cancelled online before its cash arrives", async () => {
  const sale = order();
  await sell(sale);
  await settled();
  const id = await cloudIdOf(sale);
  cloud.online = false;
  await sell(await cashFor(sale, sale.total));
  await cancelOrder(a.owner, id);
  cloud.online = true;
  const state = await settled();
  assert.deepEqual([state.review, state.cash], [1, sale.total]);
  assert.deepEqual([(await prisma.order.findUniqueOrThrow({ where: { id } })).status, await paid(id)], ["CANCELLED", 0]);
  await decideOperation(a.owner, (await waiting())[0].id, { discard: "Given back to the guest" });
  assert.equal((await settled()).review, 0);
});

test("the shift was closed meanwhile: its count stays, and the cash waits", async () => {
  cloud.online = false;
  const sale = order(true);
  await sell(sale);
  const now = Date.now();
  const shift = await prisma.cashSession.create({ data: { restaurantId: a.id, cashierId: a.people.CASHIER, cashierName: "Cora", openingFloat: 0, openedAt: new Date(now - 3_600_000), closedAt: new Date(now + 1000), expected: 100, counted: 100 } });
  await new Promise((done) => setTimeout(done, 1200));
  cloud.online = true;
  assert.equal((await settled()).review, 1);
  const [entry] = await waiting();
  assert.equal(entry.problem, "SHIFT_CLOSED");
  await decideOperation(a.owner, entry.id, { sale: { prices: "AS_SOLD", extra: "RETURNED", reason: "The cash was kept apart" } });
  assert.equal((await settled()).review, 0);
  assert.deepEqual(await prisma.cashSession.findUniqueOrThrow({ where: { id: shift.id } }), shift);
  await prisma.cashSession.delete({ where: { id: shift.id } });
});

test("scenario D: the owner changes a price while the Hub sells by the old one", async () => {
  cloud.online = false;
  const total = TOTAL, sale = order(true);
  await sell(sale);
  await prisma.menuItem.update({ where: { id: a.burger }, data: { basePrice: 600 } });
  cloud.online = true;
  assert.equal((await settled()).review, 1);
  const [entry] = await waiting();
  assert.equal(entry.problem, "PRICE_CHANGED");
  await decideOperation(a.owner, entry.id, { sale: { prices: "AS_SOLD", extra: "RETURNED", reason: "The guest paid the old price" } });
  assert.equal((await settled()).review, 0);
  const saved = await prisma.order.findUniqueOrThrow({ where: { id: await cloudIdOf(sale) } });
  assert.deepEqual([Number(saved.totalAmount), await paid(saved.id)], [total, total]);
  await prisma.menuItem.update({ where: { id: a.burger }, data: { basePrice: 500 } });
  await until(async () => { await hub.sync(); return (await till.link.request("setup", {})).setup!.till.dishes.find((d) => d.id === a.burger)!.basePrice === 500; }, "the Hub to have today's price");
});

test("scenario F: the internet comes and goes while 60 sales are sent, and answers get lost", async () => {
  const before = { orders: await prisma.order.count({ where: { restaurantId: a.id } }), payments: await prisma.payment.count({ where: { restaurantId: a.id } }) };
  cloud.online = false;
  const sales = Array.from({ length: 60 }, () => order(true));
  for (const sale of sales) await sell(sale);
  for (let i = 0; i < 12; i++) {
    cloud.online = i % 2 === 0;
    if (i % 4 === 0) cloud.loseAnswers = 1;
    void hub.sync().catch(() => {});
    await new Promise((done) => setTimeout(done, 350));
  }
  cloud.online = true;
  cloud.loseAnswers = 0;
  assert.equal((await settled()).review, 0);
  const now = { orders: await prisma.order.count({ where: { restaurantId: a.id } }), payments: await prisma.payment.count({ where: { restaurantId: a.id } }) };
  assert.deepEqual([now.orders - before.orders, now.payments - before.payments], [60, 60]);
  const numbers = await prisma.order.findMany({ where: { restaurantId: a.id }, select: { orderNumber: true } });
  assert.equal(new Set(numbers.map((n) => n.orderNumber)).size, numbers.length);
  assert.ok(numbers.every((n) => /^ORD-[1-9][0-9]{5}$/.test(n.orderNumber)));

  // Scenario G: a device comes back with its queue from before, and offers it everywhere.
  for (const sale of sales.slice(0, 10)) { await sell(sale); await syncOfflineSale(cashier(), syncBody(sale, [], new Date())); }
  await settled();
  assert.equal(await prisma.order.count({ where: { restaurantId: a.id } }), now.orders);
  assert.equal(await prisma.payment.count({ where: { restaurantId: a.id } }), now.payments);
});

test("entries that nobody can read hold nothing else up and are not sent in a storm", async () => {
  cloud.online = false;
  const bad = order(), torn = order(), newer = order(), good = Array.from({ length: 5 }, () => order());
  for (const sale of [bad, torn, newer]) await sell(sale);
  for (const sale of good) await sell(sale);
  await hub.stop();
  const file = new DatabaseSync(path.join(hub.folder, "hub.db"));
  const write = file.prepare("UPDATE operations SET data = ? WHERE id = ?");
  const change = (sale: LocalSale, edit: (entry: { operation: { total: unknown } }) => unknown) => write.run(JSON.stringify(edit(JSON.parse(String(file.prepare("SELECT data FROM operations WHERE id = ?").get(sale.id)!.data)))), sale.id);
  change(bad, (entry) => ({ ...entry, operation: { made: "up" } }));
  change(newer, (entry) => { entry.operation.total = "from another version"; return entry; });
  write.run("{ half a", torn.id);
  file.close();
  cloud.online = true;
  await hub.start();
  await until(async () => (await prisma.offlineSale.count({ where: { restaurantId: a.id, id: { in: good.map((s) => s.id) }, status: "SYNCED" } })) === 5, "the good ones to arrive");
  const calls = cloud.calls;
  await new Promise((done) => setTimeout(done, 5000));
  assert.ok(cloud.calls - calls <= 6, `${cloud.calls - calls} exchanges in five seconds`);
  const state = await hub.sync();
  assert.deepEqual([state.state, state.pending + state.review], ["ONLINE", 3], "the unreadable ones are still there and visible");
  await Promise.all([till.ready(), boss.ready()]);
});

test("over this computer's own network address: the certificate fits, orders flow, and the Hub talks to nobody but the cloud", async (t) => {
  const [address] = (await hub.ask<{ status: { addresses: string[] } }>("state")).status.addresses;
  if (!address) return t.skip("this computer is in no network");
  cloud.online = false;
  const phone = new TestDevice(hub, cloud.url, a.people.WAITER);
  await phone.open({ addresses: [address] });
  await phone.link.pair({ name: "Phone", type: "WAITER", code: (await boss.link.request("code.create", { type: "WAITER", role: "WAITER", userId: a.people.WAITER, stationIds: [] })).code });
  await phone.ready();
  const sale = order();
  await sell(sale);
  await until(() => phone.board.orders.some((o) => o.id === sale.id), "the order on the phone");
  if (process.platform === "win32") {
    const list = execFileSync("powershell.exe", ["-NoProfile", "-Command", `Get-NetTCPConnection -OwningProcess ${hub.process!.pid} -ErrorAction SilentlyContinue | Where-Object { $_.State -ne 'Listen' } | ForEach-Object { "$($_.LocalPort) $($_.RemoteAddress)" }`], { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
    const outside = list.filter((line) => { const [port, remote] = line.split(" "); return ![hub.port, hub.consolePort].includes(Number(port)) && !["127.0.0.1", "0.0.0.0", "::", "::1"].includes(remote); });
    assert.deepEqual(outside, [], "connections to somebody else");
  }
  phone.close();
  cloud.online = true;
  await until(async () => (await hub.sync()).state === "ONLINE", "the cloud");
});

test("scenario E: a copy of the Hub on another computer is turned away while the first one works", async () => {
  await hub.sync();
  const copy = new HubProcess();
  await hub.stop();
  cpSync(hub.folder, copy.folder, { recursive: true });
  copy.port = await freePort();
  copy.consolePort = await freePort();
  writeFileSync(path.join(copy.folder, "config.json"), JSON.stringify({ name: "Copy", port: copy.port, consolePort: copy.consolePort }));
  try {
    await hub.start();
    await hub.sync();
    await copy.start();
    assert.notEqual((await copy.sync()).state, "ONLINE");
    assert.equal((await hub.sync()).state, "ONLINE");
  } finally { await copy.remove(); }
});
