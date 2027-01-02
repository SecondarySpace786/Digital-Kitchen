import { cash, Cloud, endWorlds, HubProcess, newKey, TestDevice, until, world, type World } from "./hub-world";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { emptyCart } from "@/features/pos/cart";
import { localSettlement, newLocalSale, NO_CASH } from "@/features/pos/local-sale";
import { trialBalance } from "@/lib/finance/statements";
import { HubError, isLost } from "@/lib/local-hub/client";
import { settleSteps, type Step } from "@/lib/local-hub/steps";
import type { LocalSale } from "@/lib/offline/records";
import { posTotals } from "@/lib/pos/totals";
import { NO_REWARDS } from "@/lib/validations/pos";
import { prisma } from "@/lib/prisma";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import type { PosData } from "@/services/pos/catalog.service";
import { bundleHub } from "./hub-world";

/** A whole evening with five stations, tax and service charge, and then everything that can break around the Hub. */

const DISHES = { "Chicken Karahi": ["MAIN2", 1850], "Seekh Kebab": ["BBQ", 950], "Zinger Burger": ["FAST", 690], "Cold Drink": ["DRINKS", 120], "Ice Cream": ["DESSERT", 350] } as const;
type Dish = keyof typeof DISHES;
const cloud = new Cloud();
let hub = new HubProcess();
const devices: TestDevice[] = [];
const stations: Record<string, string> = {}, dishes: Record<string, string> = {};
let a: World, menu: PosData, till: TestDevice, waiter: TestDevice, owner: TestDevice;
const screens: Record<string, TestDevice> = {};

const device = (userId: string | null, on = hub) => { const d = new TestDevice(on, cloud.url, userId); devices.push(d); return d; };
const onBoard = (d: TestDevice, id: string) => d.board?.orders.find((o) => o.id === id || o.cloudId === id);
const settled = () => until(async () => { const s = await hub.sync(); return s.state === "ONLINE" && !s.pending ? s : null; }, "everything to reach the cloud", 30_000);
const sell = (from: TestDevice, sale: LocalSale) => from.link.request("sell", { sale, sentAt: new Date().toISOString() });

function sale(from: TestDevice, items: [Dish, number][], table: string | null, pay = false): LocalSale {
  const lines = items.map(([name, quantity]) => { const found = menu.dishes.find((d) => d.id === dishes[name])!; return { key: found.id, menuItemId: found.id, name: found.name, options: "", notes: "", quantity, unitPrice: found.basePrice, modifierIds: [] as string[] }; });
  const orderType = table ? "DINE_IN" as const : "TAKEAWAY" as const;
  const totals = posTotals({ lines, discount: null, taxRate: menu.restaurant.taxRate, serviceRate: table ? menu.restaurant.serviceRate : 0, deliveryFee: 0 });
  const tableId = table ? a.tables[table] : undefined;
  const draft = { orderType, tableId, guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, notes: "", items: lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity, modifierIds: [] })) };
  return newLocalSale({ data: menu, deviceId: from.key.deviceId }, { cart: { ...emptyCart(orderType), tableId: tableId ?? null }, draft, lines: lines as never, totals, payment: pay ? cash(totals.total) : NO_CASH, withOffers: false });
}

before(async () => {
  await cloud.start();
  a = await world("hub-recovery");
  await prisma.restaurant.update({ where: { id: a.id }, data: { taxRate: 16, serviceChargeRate: 5 } });
  const { id: categoryId } = await prisma.menuCategory.findFirstOrThrow({ where: { restaurantId: a.id } });
  for (const [name, [code, basePrice]] of Object.entries(DISHES)) {
    stations[code] = (await prisma.kitchenStation.create({ data: { restaurantId: a.id, name: code, code } })).id;
    dishes[name] = (await prisma.menuItem.create({ data: { restaurantId: a.id, categoryId, kitchenStationId: stations[code], name, basePrice } })).id;
  }
  await prisma.recipe.create({ data: { restaurantId: a.id, name: "Karahi", menuItemId: dishes["Chicken Karahi"], lines: { create: { ingredientId: a.chicken, quantity: 500, unit: "g" } } } });
  await hub.start();
  await hub.pair(cloud, a.owner);
  owner = await device(a.owner.userId).join("Owner dashboard", "OWNER");
  await owner.ready();
  const code = async (type: "COUNTER" | "KITCHEN" | "WAITER", role: "CASHIER" | "KITCHEN" | "WAITER", userId: string | null, stationIds: string[] = []) => (await owner.link.request("code.create", { type, role, userId, stationIds })).code;
  till = await device(a.people.CASHIER).join("Counter 01", "COUNTER", await code("COUNTER", "CASHIER", a.people.CASHIER));
  waiter = await device(a.people.WAITER).join("Waiter 01", "WAITER", await code("WAITER", "WAITER", a.people.WAITER));
  for (const [name, id] of Object.entries(stations)) screens[name] = await device(null).join(`${name} screen`, "KITCHEN", await code("KITCHEN", "KITCHEN", null, [id]));
  menu = (await till.link.request("setup", {})).setup!.till;
});
after(async () => { for (const d of devices) d.close(); await hub.remove(); cloud.stop(); await endWorlds([a]); });

test("Table T-08: four dishes, four stations, served, paid in cash, and online exactly once", async () => {
  await syncLedger(a.id);
  const count = async () => ({ orders: await prisma.order.count({ where: { restaurantId: a.id } }), payments: await prisma.payment.count({ where: { restaurantId: a.id } }), used: Number((await prisma.stockMovement.aggregate({ where: { restaurantId: a.id, type: "CONSUMPTION" }, _sum: { quantity: true } }))._sum.quantity ?? 0), entries: await prisma.journalEntry.count({ where: { restaurantId: a.id } }) });
  const before = await count();
  cloud.online = false;
  const order = sale(till, [["Chicken Karahi", 1], ["Zinger Burger", 2], ["Cold Drink", 3], ["Ice Cream", 1]], "T-08");
  assert.equal((await sell(till, order)).status, "ACCEPTED");
  const at = ["MAIN2", "FAST", "DRINKS", "DESSERT"] as const;
  for (const [i, name] of at.entries()) {
    const shown = await until(() => onBoard(screens[name], order.id), `the ticket at ${name}`);
    assert.deepEqual(shown.items.map((x) => x.name), [["Chicken Karahi"], ["Zinger Burger"], ["Cold Drink"], ["Ice Cream"]][i], "only the station's own dishes");
  }
  assert.equal(onBoard(screens.BBQ, order.id), undefined, "a station without dishes in it sees nothing");
  for (const name of at) await screens[name].link.request("order.move", { op: randomUUID(), orderId: order.id, status: "PREPARING" });
  for (const name of at.slice(0, 3)) await screens[name].link.request("order.move", { op: randomUUID(), orderId: order.id, status: "READY" });
  await until(() => onBoard(waiter, order.id)!.items.filter((i) => i.status === "READY").length === 3, "three parts to be ready");
  assert.equal(onBoard(waiter, order.id)!.status, "PREPARING");
  await screens.DESSERT.link.request("order.move", { op: randomUUID(), orderId: order.id, status: "READY" });
  await until(() => onBoard(waiter, order.id)!.status === "READY" && onBoard(till, order.id)!.status === "READY", "the waiter and the till to hear it");
  await waiter.link.request("order.move", { op: randomUUID(), orderId: order.id, status: "SERVED" });
  const open = await until(() => { const o = onBoard(till, order.id); return o?.status === "SERVED" ? o : null; }, "the till to see it served");
  const [payment] = localSettlement({ data: menu, deviceId: till.key.deviceId }, [{ id: open.id, orderNumber: open.localReference!, balance: open.total, localId: open.id }], cash(open.total), { orderType: "DINE_IN", tableNumber: "T-08" });
  await sell(till, payment);
  await until(() => owner.board.tables.find((t) => t.number === "T-08")?.status === "NEEDS_CLEANING", "the owner's floor to follow");
  assert.equal((await owner.link.request("status", {})).cloud.cash, open.total, "provisional cash is counted apart");

  cloud.online = true;
  assert.equal((await settled()).review, 0);
  const stored = await prisma.order.findMany({ where: { restaurantId: a.id, table: { number: "T-08" } }, include: { items: true, payments: true, table: true } });
  assert.equal(stored.length, 1);
  const [{ items, payments, ...saved }] = stored;
  assert.match(saved.orderNumber, /^ORD-[1-9][0-9]{5}$/);
  assert.match(order.localReference, /^LOCAL-[1-9][0-9]{5}$/);
  const subtotal = 1850 + 2 * 690 + 3 * 120 + 350, service = subtotal * 0.05;
  assert.deepEqual([saved.status, Number(saved.subtotal), Number(saved.serviceCharge), saved.table!.status], ["COMPLETED", subtotal, service, "NEEDS_CLEANING"]);
  assert.equal(Number(saved.totalAmount), order.total, "the guest paid what the books say");
  assert.deepEqual(items.map((i) => [i.nameSnapshot, i.quantity, Number(i.unitPrice)]).sort(), [["Chicken Karahi", 1, 1850], ["Cold Drink", 3, 120], ["Ice Cream", 1, 350], ["Zinger Burger", 2, 690]]);
  assert.deepEqual(payments.map((p) => [p.status, Number(p.amount)]), [["SUCCEEDED", order.total]]);
  await syncLedger(a.id);
  const now = await count();
  assert.deepEqual([now.orders - before.orders, now.payments - before.payments, Math.abs(now.used - before.used)], [1, 1, 500]);
  await syncLedger(a.id);
  assert.equal((await count()).entries, now.entries, "the ledger takes nothing twice");
  assert.equal(trialBalance(await balances(a.id)).balanced, true);
});

test("a slow cloud gets less at a time, and everything arrives once", async () => {
  cloud.online = false;
  const before = await prisma.order.count({ where: { restaurantId: a.id } });
  for (let i = 0; i < 12; i++) await sell(till, sale(till, [["Cold Drink", 1]], null, true));
  // The gateway gives up after the work was done, as Vercel does.
  cloud.tooSlow = 2;
  cloud.online = true;
  await settled();
  assert.ok(cloud.sizes.at(-3)! > cloud.sizes.at(-1)! || cloud.sizes.some((n, i) => i && n && n < cloud.sizes[i - 1]), `amounts: ${cloud.sizes.join()}`);
  assert.equal(await prisma.order.count({ where: { restaurantId: a.id } }), before + 12);
});

test("hundreds of old devices do not keep the Hub from synchronizing", async () => {
  await hub.stop();
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(hub.folder, "hub.db"));
  const put = db.prepare("INSERT INTO devices VALUES (?, ?)");
  for (let i = 0; i < 230; i++) { const { deviceId, publicKey } = newKey(); put.run(deviceId, JSON.stringify({ id: deviceId, name: `Old ${i}`, type: "WAITER", role: "WAITER", userId: null, userName: null, stationIds: [], status: "REVOKED", appVersion: null, registeredAt: new Date(0).toISOString(), lastSeenAt: null, publicKey })); }
  db.close();
  await hub.start();
  await till.ready();
  assert.equal((await settled()).state, "ONLINE");
});

describe("the other disk", () => {
  const usb = () => path.join(hub.folder, "usb");
  test("backups go to a chosen folder, and on without it", async () => {
    mkdirSync(usb());
    await assert.rejects(hub.ask("backup-folder", { folder: "relative" }), /full path/);
    await hub.ask("backup-folder", { folder: usb() });
    await hub.ask("backup");
    assert.equal(readdirSync(usb()).length, 1);
  });
  test("a disk that is gone stops neither the Hub nor the backups", { skip: process.platform !== "win32" && "needs a drive letter" }, async () => {
    await hub.stop();
    const config = path.join(hub.folder, "config.json");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, "utf8")), backupFolder: "Q:\\gone" }));
    await hub.start();
    await till.ready();
    await hub.ask("backup");
    const { status } = await hub.ask<{ status: { backup: { lastAt: string; message: string } } }>("state");
    assert.match(status.backup.message, /cannot be reached/);
    assert.ok(Date.now() - Date.parse(status.backup.lastAt) < 10_000);
    assert.equal((await hub.sync()).state, "ONLINE");
    await hub.ask("backup-folder", { folder: "" });
  });
});

describe("the Hub is lost", () => {
  /** What lib/local-hub/browser.ts does with the browser's storage, here with a list. */
  const journal = (d: TestDevice) => {
    let steps: Step[] = [];
    const personId = () => d.state.self?.person?.id ?? null;
    return {
      list: () => steps,
      move: async (orderId: string, status: "PREPARING" | "READY") => { const op = randomUUID(); steps.push({ id: op, restaurantId: a.id, personId: personId(), at: new Date().toISOString(), data: { op, orderId, status } }); await d.link.request("order.move", { op, orderId, status }); },
      settle: () => settleSteps({ read: async () => [...steps], remove: async (ids) => { steps = steps.filter((s) => !ids.includes(s.id)); } }, { states: (ids) => d.link.request("step.status", { ids }), repeat: (data) => d.link.request("order.move", data) }, { restaurantId: a.id, personId: personId() }, (e) => (e instanceof HubError && !isLost(e) ? e.code : null)),
    };
  };

  test("kitchen steps taken after the last backup survive a restored Hub, with their own times", async () => {
    await Promise.all([screens.MAIN2.ready(), screens.FAST.ready(), till.ready()]);
    cloud.online = false;
    await hub.sync();
    const order = sale(till, [["Chicken Karahi", 1], ["Zinger Burger", 1]], "T-07");
    await sell(till, order);
    await hub.ask("backup");
    const main = journal(screens.MAIN2), fast = journal(screens.FAST);
    await until(() => onBoard(screens.FAST, order.id), "the ticket");
    await main.move(order.id, "PREPARING");
    await main.move(order.id, "READY");
    await fast.move(order.id, "PREPARING");
    const cookedAt = Date.now();
    await main.settle();
    assert.equal(main.list().length, 2, "a step is kept while only the Hub has it");

    const { code } = await hub.ask<{ code: string }>("recovery");
    const folder = path.join(hub.folder, "backups");
    const file = path.join(folder, readdirSync(folder).sort().at(-1)!);
    await hub.kill();
    for (const part of ["", "-wal", "-shm"]) rmSync(path.join(hub.folder, `hub.db${part}`), { force: true });
    const run = spawnSync(process.execPath, ["--no-warnings", await bundleHub(), "restore", "--data", hub.folder, "--file", file, "--code", code], { encoding: "utf8", timeout: 30_000 });
    assert.equal(run.status, 0, run.stderr);
    await hub.start();
    await Promise.all([screens.MAIN2.ready(), screens.FAST.ready(), till.ready()]);
    await until(() => onBoard(till, order.id)?.status === "APPROVED", "the board from the backup");

    assert.deepEqual([await main.settle(), await fast.settle()], [2, 1]);
    assert.deepEqual([await main.settle(), await fast.settle()], [0, 0], "nothing is repeated twice");
    await until(() => onBoard(till, order.id)?.status === "PREPARING", "the kitchen's work to be back");
    await new Promise((done) => setTimeout(done, 1200));
    cloud.online = true;
    await settled();
    await main.settle();
    assert.equal(main.list().length, 0, "forgotten once the cloud has it");
    const stored = await prisma.order.findFirstOrThrow({ where: { restaurantId: a.id, table: { number: "T-07" } }, include: { items: true } });
    const karahi = stored.items.find((i) => i.nameSnapshot === "Chicken Karahi")!;
    assert.equal(stored.status, "PREPARING");
    assert.deepEqual([karahi.status, stored.items.find((i) => i.nameSnapshot === "Zinger Burger")!.status], ["READY", "PREPARING"]);
    assert.ok(karahi.readyAt! <= new Date(cookedAt), "the time it was cooked, not the time it was repeated");
  });

  test("without any backup, a new Hub gets the sale from the till and the steps from the kitchen", async () => {
    cloud.online = false;
    await hub.sync();
    const order = sale(till, [["Chicken Karahi", 2]], "T-06");
    await sell(till, order);
    const main = journal(screens.MAIN2);
    await until(() => onBoard(screens.MAIN2, order.id), "the ticket");
    await main.move(order.id, "PREPARING");
    await main.move(order.id, "READY");
    await hub.remove();

    cloud.online = true;
    hub = new HubProcess();
    await hub.start();
    await hub.pair(cloud, a.owner);
    const boss = await device(a.owner.userId, hub).join("Owner dashboard", "OWNER");
    await boss.ready();
    const cook = device(null, hub);
    cook.key = screens.MAIN2.key;
    await cook.join("MAIN2 screen", "KITCHEN", (await boss.link.request("code.create", { type: "KITCHEN", role: "KITCHEN", userId: null, stationIds: [stations.MAIN2] })).code);
    await cook.ready();
    const moved = journal(cook);
    moved.list().push(...main.list());
    await moved.settle();
    assert.equal(moved.list().length, 2, "the order is not here yet, so its steps wait");

    // The till brings its own copy online, and the new Hub learns of the order from the cloud.
    const { syncOfflineSale } = await import("@/services/offline/offline-sale.service");
    const { syncBody } = await import("@/lib/offline/records");
    const { actor } = await import("./hub-world");
    const reply = await syncOfflineSale(actor("CASHIER", a.people.CASHIER, a.id), syncBody(order, [], new Date()));
    assert.equal(reply.status, "SYNCED");
    await settled();
    assert.equal(await moved.settle(), 2);
    await settled();
    const stored = await prisma.order.findMany({ where: { restaurantId: a.id, table: { number: "T-06" } } });
    assert.deepEqual(stored.map((o) => o.status), ["READY"]);
  });
});

test("a Hub that cannot start says why, and Stop ends it", { timeout: 40_000 }, async () => {
  const broken = new HubProcess();
  await broken.start();
  await broken.stop();
  const blocker = net.createServer();
  await new Promise<void>((done) => blocker.listen(broken.port, "0.0.0.0", done));
  const run = (command: string) => spawnSync(process.execPath, ["--no-warnings", file, command, "--data", broken.folder], { encoding: "utf8", timeout: 30_000 });
  const file = await bundleHub();
  const supervisor = spawn(process.execPath, ["--no-warnings", file, "supervise", "--data", broken.folder], { stdio: "ignore" });
  const gone = new Promise<number | null>((done) => supervisor.once("exit", done));
  await until(() => /Starting again/.test(broken.logFile()), "the first failure");
  assert.match(run("status").stdout, /Another program on this computer already uses port/);
  run("stop");
  assert.equal(await Promise.race([gone, new Promise((done) => setTimeout(() => done("still there"), 15_000))]), 0);
  blocker.close();
  rmSync(broken.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
