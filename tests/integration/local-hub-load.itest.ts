import { Cloud, endWorlds, HubProcess, makeSale, TestDevice, until, world, type World } from "./hub-world";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { HubError } from "@/lib/local-hub/client";
import { generateLocalOrderNumber } from "@/lib/order-number";
import type { HubEvent } from "@/lib/local-hub/model";
import { prisma } from "@/lib/prisma";
import type { PosData } from "@/services/pos/catalog.service";

/** How fast the Hub is. The devices are simulated: real encrypted connections, but all from this computer and without Wi-Fi. */

const LIMIT_MS = 500;
const cloud = new Cloud();
const hub = new HubProcess();
const devices: TestDevice[] = [];
let a: World, menu: PosData;

const quantile = (times: number[], q: number) => Math.round([...times].sort((x, y) => x - y)[Math.min(times.length - 1, Math.floor(times.length * q))] * 10) / 10;
const figures = (times: number[]) => `middle ${quantile(times, 0.5)} ms, p95 ${quantile(times, 0.95)} ms, slowest ${quantile(times, 1)} ms (${times.length} samples)`;
/** Two of several hundred sales may draw the same number. The Hub says so, and the till takes another, as in lib/local-hub/sales.ts. */
const sell = (from: TestDevice) => {
  const sale = makeSale(a, menu, from.key.deviceId, [{ dish: "burger", quantity: 1 }, { dish: "juice", quantity: 1 }], { pay: 700 });
  const send = (): Promise<unknown> => from.link.request("sell", { sale, sentAt: new Date().toISOString() }).catch((error) => { if (!(error instanceof HubError) || error.code !== "REFERENCE_TAKEN") throw error; sale.localReference = generateLocalOrderNumber(); return send(); });
  return { sale, sent: send() };
};
/** Resolves with the moment a device hears of something, not with the moment the test looks. */
const hears = (device: TestDevice, test: (event: HubEvent) => boolean) => new Promise<number>((done) => {
  const push = device.events.push;
  device.events.push = (...events) => { if (events.some(test)) { device.events.push = push; done(performance.now()); } return push.apply(device.events, events); };
});
const onBoard = async (device: TestDevice, id: string) => { await until(() => device.board.orders.some((o) => o.id === id), "the order on the board"); return performance.now(); };
const orderIn = (event: HubEvent, id: string, status?: string) => !!event.orders?.some((o) => o.id === id && (!status || o.status === status));
const cpuSeconds = () => process.platform === "win32" ? Number(execFileSync("powershell.exe", ["-NoProfile", "-Command", `[Console]::Write((Get-Process -Id ${hub.process!.pid}).CPU.ToString([cultureinfo]::InvariantCulture))`], { encoding: "utf8" })) : NaN;
const online = () => until(async () => { const s = await hub.sync(); return s.state === "ONLINE" && !s.pending; }, "the queue to be empty", 300_000);

before(async () => {
  await cloud.start();
  a = await world("hub-load");
  await hub.start();
  await hub.pair(cloud, a.owner);
});
after(async () => { devices.forEach((d) => d.close()); await hub.remove(); cloud.stop(); await endWorlds([a]); });

test("orders, kitchen and tables with 2, 5, 10 and 20 devices", async (t) => {
  t.diagnostic(`Hub start: ${hub.startMs} ms`);
  for (const count of [2, 5, 10, 20]) {
    while (devices.length < count) { const d = await new TestDevice(hub, cloud.url, a.owner.userId).join(`Device ${devices.length + 1}`, "MANAGER"); await d.ready(); devices.push(d); }
    menu ??= (await devices[0].link.request("setup", {})).setup!.till;
    cloud.online = false;
    const accept: number[] = [], kitchen: number[] = [], ready: number[] = [], floor: number[] = [];
    for (let round = 0; round < 12; round++) {
      const till = devices[round % count], cook = devices[(round + 1) % count];
      const start = performance.now();
      const made = sell(till);
      const shown = hears(cook, (e) => orderIn(e, made.sale.id));
      await made.sent;
      accept.push(performance.now() - start);
      kitchen.push((await shown) - start);
      await cook.link.request("order.move", { op: crypto.randomUUID(), orderId: made.sale.id, status: "PREPARING" });
      const told = hears(till, (e) => orderIn(e, made.sale.id, "READY"));
      const cooked = performance.now();
      await cook.link.request("order.move", { op: crypto.randomUUID(), orderId: made.sale.id, status: "READY" });
      ready.push((await told) - cooked);
      await cook.link.request("order.move", { op: crypto.randomUUID(), orderId: made.sale.id, status: "SERVED" });
      const tableId = a.tables["T-09"], free = till.board.tables.find((x) => x.id === tableId)!.status === "AVAILABLE";
      const seen = hears(cook, (e) => !!e.tables?.some((x) => x.id === tableId)), seated = performance.now();
      await till.link.request("table.set", { op: crypto.randomUUID(), tableId, status: free ? "OCCUPIED" : "AVAILABLE" });
      floor.push((await seen) - seated);
    }
    for (const [name, times] of Object.entries({ "order accepted": accept, "till to kitchen": kitchen, "kitchen to waiter": ready, "table change": floor })) {
      t.diagnostic(`${count} devices, ${name}: ${figures(times)}`);
      assert.ok(quantile(times, 0.95) < LIMIT_MS, `${name} with ${count} devices: ${figures(times)}`);
    }
    cloud.online = true;
    await online();
  }
});

test("everybody sells at the same moment", async (t) => {
  cloud.online = false;
  const start = performance.now();
  const watcher = devices[0], made = devices.map((d) => sell(d));
  const shown = made.map((m) => onBoard(watcher, m.sale.id));
  await Promise.all(made.map((m) => m.sent));
  const times = (await Promise.all(shown)).map((at) => at - start);
  t.diagnostic(`20 orders at once, till to kitchen: ${figures(times)}`);
  assert.ok(quantile(times, 0.95) < LIMIT_MS);
});


test("a device that lost its connection is back quickly", async (t) => {
  const times: number[] = [];
  for (let i = 0; i < 8; i++) {
    const device = devices[i];
    device.cut();
    await until(() => device.state.phase !== "READY", "the cut to be noticed");
    const start = performance.now();
    await device.ready();
    times.push(performance.now() - start);
  }
  t.diagnostic(`Reconnect after a cut: ${figures(times)}`);
});

test("queues of 10, 50, 100 and 500 sales reach the cloud once", async (t) => {
  cloud.online = true;
  await online();
  for (const size of [10, 50, 100, 500]) {
    cloud.online = false;
    const before = await prisma.order.count({ where: { restaurantId: a.id } });
    const file = () => ["", "-wal"].reduce((sum, part) => sum + (statSync(path.join(hub.folder, `hub.db${part}`), { throwIfNoEntry: false })?.size ?? 0), 0);
    const bytes = file();
    for (let i = 0; i < size; i += 20) await Promise.all(devices.slice(0, Math.min(20, size - i)).map((d) => sell(d).sent));
    const grown = file() - bytes;
    const cpu = cpuSeconds(), start = performance.now();
    cloud.online = true;
    await online();
    const ms = performance.now() - start;
    assert.equal(await prisma.order.count({ where: { restaurantId: a.id } }), before + size);
    t.diagnostic(`${size} sales: online in ${(ms / 1000).toFixed(1)} s (${Math.round(ms / size)} ms each), processor ${(cpuSeconds() - cpu).toFixed(1)} s, file grew ${Math.round(grown / 1024)} kB`);
  }
  const { status } = await hub.ask<{ status: { memoryBytes?: number } }>("state");
  t.diagnostic(`Hub after the test: ${JSON.stringify(status).slice(0, 400)}`);
  const paid = await prisma.payment.aggregate({ where: { restaurantId: a.id }, _sum: { amount: true }, _count: true });
  const sold = await prisma.order.aggregate({ where: { restaurantId: a.id }, _sum: { totalAmount: true }, _count: true });
  assert.deepEqual([Number(paid._sum.amount), paid._count], [Number(sold._sum.totalAmount), sold._count]);
});
