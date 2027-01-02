import { bundleHub, Cloud, endWorlds, freePort, HubProcess, makeSale, TestDevice, until, world, type World } from "./hub-world";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { HubError } from "@/lib/local-hub/client";
import type { PrintJob, Printer } from "@/lib/local-hub/protocol";
import type { LocalSale } from "@/lib/offline/records";
import { prisma } from "@/lib/prisma";
import type { PosData } from "@/services/pos/catalog.service";

/** What happens around the Hub: printers, backups, installing and updating. The printers here are simulated. */

class FakePrinter {
  papers: string[] = [];
  mode: "ok" | "empty" | "breaks" | "closes" | "silent" = "ok";
  private server = net.createServer((socket) => {
    const parts: Buffer[] = [];
    socket.on("error", () => {});
    socket.on("data", (data) => {
      const asksStatus = data.subarray(-3).equals(Buffer.from([0x10, 0x04, 0x04]));
      const content = asksStatus ? data.subarray(0, -3) : data;
      if (content.length) {
        parts.push(content);
        if (this.mode === "breaks") return void socket.destroy();
        if (this.mode === "closes") return void socket.end();
      }
      if (asksStatus && this.mode !== "silent") socket.write(Uint8Array.of(this.mode === "empty" ? 0x72 : 0x12));
    });
    socket.on("close", () => { if (parts.length) this.papers.push(Buffer.concat(parts).toString("latin1")); });
  });
  port = 0;
  async on(port = 0) { await new Promise<void>((done) => this.server.listen(port, "127.0.0.1", done)); this.port = (this.server.address() as AddressInfo).port; return this; }
  off = () => new Promise<void>((done) => this.server.close(() => done()));
}

const cloud = new Cloud();
const hub = new HubProcess();
const kitchen = new FakePrinter(), counter = new FakePrinter();
let a: World, manager: TestDevice, menu: PosData;
const sale = (quantity = 1, pay?: number): LocalSale => makeSale(a, menu, manager.key.deviceId, [{ dish: "burger", quantity }], { pay });
const sell = (s: LocalSale) => manager.link.request("sell", { sale: s, sentAt: new Date().toISOString() });
const jobs = async () => (await manager.link.request("printers", {})).jobs;
const job = (id: string, status: PrintJob["status"]) => until(async () => (await jobs()).find((j) => j.id === id && j.status === status), `print job to be ${status}`, 40_000);
const receipt = (s: LocalSale, extra: { op?: string; again?: boolean } = {}) => manager.link.request("print", { op: extra.op ?? randomUUID(), what: { kind: "receipt", saleId: s.id, slip: s.slip }, again: extra.again });
const ticketsFor = (reference: string) => kitchen.papers.filter((p) => p.includes(reference));
const counts = async () => ({ orders: await prisma.order.count({ where: { restaurantId: a.id } }), payments: await prisma.payment.count({ where: { restaurantId: a.id } }) });

before(async () => {
  await cloud.start();
  await Promise.all([kitchen.on(), counter.on()]);
  a = await world("hub-care");
  await hub.start();
  await hub.pair(cloud, a.owner);
  manager = await new TestDevice(hub, cloud.url, a.owner.userId).join("Office", "MANAGER");
  await manager.ready();
  menu = (await manager.link.request("setup", {})).setup!.till;
});
after(async () => { manager.close(); await hub.remove(); await Promise.all([kitchen.off(), counter.off()]); cloud.stop(); await endWorlds([a]); });

describe("printing through the Hub (simulated printers)", () => {
  const add = (name: string, port: number, rest: Partial<Printer>) => manager.link.request("printer.save", { name, kind: "NETWORK", target: "127.0.0.1", port, width: 80, ...rest });
  let receiptPrinter: Printer;

  test("only addresses inside the restaurant are accepted", async () => {
    await assert.rejects(manager.link.request("printer.save", { name: "Far away", kind: "NETWORK", target: "8.8.8.8", width: 80 }), (e: unknown) => e instanceof HubError && e.code === "BAD_ADDRESS");
  });

  test("an accepted order prints one kitchen ticket, and none again after it is online", async () => {
    await add("Kitchen", kitchen.port, { stations: ["ALL"] });
    receiptPrinter = await add("Counter", counter.port, { receipts: true, width: 58 });
    cloud.online = false;
    const s = sale(2);
    await sell(s);
    await until(() => ticketsFor(s.localReference).length, "the ticket");
    await sell(s);
    cloud.online = true;
    await until(async () => { const state = await hub.sync(); return state.state === "ONLINE" && !state.pending; }, "the order to be online");
    await new Promise((done) => setTimeout(done, 800));
    assert.equal(ticketsFor(s.localReference).length, 1);
    assert.match(ticketsFor(s.localReference)[0], /2 x Burger/);
  });

  test("a provisional receipt says so, prints once, and a second one is marked as a copy", async () => {
    const s = sale(1, 500);
    await sell(s);
    const op = randomUUID();
    const [first] = (await receipt(s, { op })).jobs;
    await job(first.id, "DONE");
    assert.equal((await receipt(s, { op })).jobs[0].id, first.id);
    assert.equal((await receipt(s)).jobs[0].id, first.id);
    assert.equal(counter.papers.length, 1);
    assert.match(counter.papers[0].replace(/\s+/g, " "), /OFFLINE RECEIPT - PENDING CLOUD SYNCHRONIZATION/);
    const [copy] = (await receipt(s, { again: true })).jobs;
    await job(copy.id, "DONE");
    assert.match(counter.papers[1], /DUPLICATE COPY/);
  });

  test("no paper: nothing is lost, and it prints once the roll is changed", async () => {
    counter.mode = "empty";
    const before = counter.papers.length;
    const s = sale(1, 500);
    const [{ id }] = (await receipt(s)).jobs;
    await until(async () => (await jobs()).find((j) => j.id === id)!.attempts > 0, "the first try");
    assert.match((await jobs()).find((j) => j.id === id)!.message!, /out of paper/);
    assert.equal(counter.papers.length, before);
    counter.mode = "ok";
    await job(id, "DONE");
    assert.equal(counter.papers.length, before + 1);
  });

  test("a connection that breaks while printing is never repeated by itself", async () => {
    counter.mode = "breaks";
    const s = sale(1, 500);
    const [{ id }] = (await receipt(s)).jobs;
    await job(id, "UNCERTAIN");
    counter.mode = "ok";
    const before = counter.papers.length;
    await new Promise((done) => setTimeout(done, 2500));
    assert.equal(counter.papers.length, before);
    await manager.link.request("job.retry", { jobId: id });
    await job(id, "DONE");
    assert.match(counter.papers.at(-1)!, /MAY BE A SECOND COPY/);
  });

  test("a printer that answered before and closes without confirming is not reported as printed", async () => {
    counter.mode = "closes";
    const [{ id }] = (await receipt(sale(1, 500))).jobs;
    assert.match((await job(id, "UNCERTAIN")).message!, /closed the connection/);
    counter.mode = "ok";
  });

  test("a printer that says nothing back is not reported as proven", async () => {
    counter.mode = "silent";
    const [{ id }] = (await receipt(sale(1, 500))).jobs;
    assert.match((await job(id, "DONE")).message!, /does not say/);
    counter.mode = "ok";
  });

  test("the Hub stops while a job is being sent: somebody has to look", async () => {
    const s = sale(1, 500);
    const stuck = net.createServer((socket) => socket.on("error", () => {}));
    await new Promise<void>((done) => stuck.listen(0, "127.0.0.1", done));
    const slow = await add("Slow", (stuck.address() as AddressInfo).port, { receipts: false });
    const { jobs: [{ id }] } = await manager.link.request("print", { op: randomUUID(), what: { kind: "receipt", saleId: s.id, slip: s.slip }, printerId: slow.id });
    await job(id, "SENDING");
    await hub.kill();
    stuck.close();
    await hub.start();
    await until(() => manager.state.phase !== "READY", "the device to notice").catch(() => {});
    await manager.ready();
    assert.equal((await jobs()).find((j) => j.id === id)!.status, "UNCERTAIN");
    await manager.link.request("printer.remove", { printerId: slow.id });
    assert.ok(receiptPrinter.id);
  });
});

describe("backups", () => {
  test("a backup is useless without the recovery code, and restoring one records nothing twice", async () => {
    cloud.online = false;
    const s = sale(1, 500);
    await sell(s);
    const before = await counts();
    await hub.ask("backup");
    const folder = path.join(hub.folder, "backups");
    const file = readFileSync(path.join(folder, readdirSync(folder).sort().at(-1)!));
    assert.ok(!file.includes(s.localReference) && !file.includes("Burger"));
    const { code } = await hub.ask<{ code: string }>("recovery");

    // The sale reaches the cloud after the backup, so the restored Hub will offer it a second time.
    cloud.online = true;
    await until(async () => { const state = await hub.sync(); return state.state === "ONLINE" && !state.pending; }, "the sale to be online");
    const recorded = await counts();
    assert.deepEqual(recorded, { orders: before.orders + 1, payments: before.payments + 1 });

    const restore = (key: string) => fetch(`http://127.0.0.1:${hub.consolePort}/api/restore`, { method: "POST", headers: { "x-tableos-console": "1", "x-recovery-code": key }, body: file });
    assert.match((await (await restore("WRONG-CODE")).json()).error, /recovery code/i);
    const gone = new Promise((done) => hub.process!.once("exit", done));
    assert.equal((await restore(code)).status, 200);
    await gone;
    assert.ok(readdirSync(hub.folder).some((f) => f.includes("before-restore")), "the data from before is kept");
    await hub.start();
    await manager.ready();
    await until(async () => { const state = await hub.sync(); return state.state === "ONLINE" && !state.pending; }, "the restored Hub to settle");
    assert.deepEqual(await counts(), recorded);
  });

  test("a damaged data file stops the Hub instead of being replaced by an empty one", async () => {
    await hub.stop();
    const file = path.join(hub.folder, "hub.db");
    const good = readFileSync(file);
    const bad = Buffer.from(good);
    bad.fill(0x41, 0, Math.min(bad.length, 20_000));
    for (const part of ["-wal", "-shm"]) rmSync(file + part, { force: true });
    writeFileSync(file, bad);
    const run = spawnSync(process.execPath, ["--no-warnings", await bundleHub(), "run", "--data", hub.folder], { encoding: "utf8", timeout: 20_000 });
    assert.equal(run.status, 70, run.stderr);
    assert.ok(readFileSync(file).equals(bad), "nothing was overwritten");
    writeFileSync(file, good);
    await hub.start();
    await manager.ready();
  });
});

describe("installing and updating on Windows", { skip: process.platform !== "win32" && "needs Windows" }, () => {
  const files = mkdtempSync(path.join(os.tmpdir(), "hub-setup-"));
  const target = path.join(mkdtempSync(path.join(os.tmpdir(), "hub-installed-")), "TableOS Local Hub");
  const install = () => spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(files, "install.ps1"), "-Quiet", "-NoStart", "-NoShortcuts", "-Folder", target], { encoding: "utf8", timeout: 90_000 });
  const seal = () => writeFileSync(path.join(files, "files.sha256"), ["node.exe", "hub.cjs", "uninstall.ps1", "README.txt", "TableOS Local Hub.cmd", "LICENSE-node.txt"].map((n) => `${createHash("sha256").update(readFileSync(path.join(files, n))).digest("hex").toUpperCase()}  ${n}\r\n`).join(""));
  let installed: HubProcess | null = null;
  after(async () => { await installed?.remove(); rmSync(files, { recursive: true, force: true }); rmSync(path.dirname(target), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); });

  test("a damaged setup file installs nothing", async () => {
    mkdirSync(files, { recursive: true });
    copyFileSync(process.execPath, path.join(files, "node.exe"));
    copyFileSync(await bundleHub(), path.join(files, "hub.cjs"));
    for (const name of ["install.ps1", "uninstall.ps1", "README.txt", "TableOS Local Hub.cmd"]) copyFileSync(path.join("local-hub/windows", name), path.join(files, name));
    writeFileSync(path.join(files, "LICENSE-node.txt"), "license");
    seal();
    writeFileSync(path.join(files, "README.txt"), "changed on the way");
    const run = install();
    assert.equal(run.status, 1);
    assert.match(run.stdout, /damaged \(README.txt\)/);
    assert.ok(!existsSync(target));
    seal();
  });

  test("the installed Hub works, and an update keeps what has not reached the cloud", async (t) => {
    // The setup talks to the Hub of its own folder, never to another one on this computer.
    mkdirSync(path.join(target, "data"), { recursive: true });
    writeFileSync(path.join(target, "data", "config.json"), JSON.stringify({ name: "Installed", port: await freePort(), consolePort: await freePort(), backupFolder: null }));
    const first = install();
    assert.equal(first.status, 0, first.stdout + first.stderr);
    const program = { node: path.join(target, "app", "node.exe"), file: path.join(target, "app", "hub.cjs") };
    // The new Hub takes over from the one of the other tests, which has nothing left to send.
    await hub.stop();
    installed = new HubProcess(program);
    await installed.start();
    await installed.pair(cloud, a.owner);
    const device = await new TestDevice(installed, cloud.url, a.owner.userId).join("Office", "MANAGER");
    // An open device keeps the whole run alive when this test fails.
    t.after(() => device.close());
    await device.ready();
    cloud.online = false;
    const s = makeSale(a, menu, device.key.deviceId, [{ dish: "burger", quantity: 1 }], { pay: 500 });
    await device.link.request("sell", { sale: s, sentAt: new Date().toISOString() });
    const before = await counts();

    await installed.stop();
    writeFileSync(path.join(files, "hub.cjs"), `${readFileSync(path.join(files, "hub.cjs"), "utf8")}\n// next version\n`);
    seal();
    assert.equal(install().status, 0);
    assert.match(readFileSync(program.file, "utf8"), /next version/);
    await installed.start();
    await device.ready();
    assert.equal((await device.link.request("sale.status", { ids: [s.id] }))[0].status, "ACCEPTED");
    cloud.online = true;
    await until(async () => { const state = await installed!.sync(); return state.state === "ONLINE" && !state.pending; }, "the sale from before the update");
    assert.deepEqual(await counts(), { orders: before.orders + 1, payments: before.payments + 1 });
  });

  test("removing the program keeps the data", async () => {
    await installed!.stop();
    writeFileSync(path.join(target, "data", "hub.db"), "kept");
    const run = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(target, "app", "uninstall.ps1"), "-Quiet"], { encoding: "utf8", timeout: 60_000 });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.ok(!existsSync(path.join(target, "app", "hub.cjs")));
    assert.equal(readFileSync(path.join(target, "data", "hub.db"), "utf8"), "kept");
  });
});
