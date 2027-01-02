import "./env";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, createPrivateKey, generateKeyPairSync, randomUUID, sign, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http, { type Server } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { emptyCart } from "@/features/pos/cart";
import { newLocalSale, NO_CASH, type CashTaken } from "@/features/pos/local-sale";
import type { LocalSale } from "@/lib/offline/records";
import { NO_REWARDS, type PosDraft } from "@/lib/validations/pos";
import { roleAccess } from "@/lib/viewer";
import type { PosData } from "@/services/pos/catalog.service";
import { createWorkspace } from "./fixture";
import { handleApiError } from "@/lib/errors";
import { HubLink, type DeviceKey, type LinkState } from "@/lib/local-hub/client";
import { pairHubSchema, syncSchema } from "@/lib/local-hub/cloud-protocol";
import type { DeviceType, HubEvent } from "@/lib/local-hub/model";
import { prisma } from "@/lib/prisma";
import { bundleHub as buildHub } from "@/scripts/local-hub/bundle.mjs";
import { certificateOf, createHubCode, hubOf, pairHub, passFor, type HubManager } from "@/services/local-hub/identity.service";
import { syncHub } from "@/services/local-hub/sync.service";

/** A real Hub process, a small HTTP server that runs the cloud's real services, and clients that really check the certificate. */

export const until = async <T>(read: () => T | Promise<T>, what: string, limit = 15_000): Promise<NonNullable<T>> => {
  const end = Date.now() + limit;
  for (;;) {
    const value = await read();
    if (value) return value as NonNullable<T>;
    if (Date.now() > end) throw new Error(`Timed out waiting for: ${what}`);
    await new Promise((done) => setTimeout(done, 15));
  }
};
export const freePort = () => new Promise<number>((done) => { const server = createServer().listen(0, "127.0.0.1", () => { const { port } = server.address() as AddressInfo; server.close(() => done(port)); }); });

/** The cloud, with a plug that can be pulled and answers that can be lost on the way. */
export class Cloud {
  online = true;
  /** How many of the next answers get lost after the work was done. */
  loseAnswers = 0;
  /** How many of the next exchanges with work in them take longer than the gateway waits. */
  tooSlow = 0;
  /** How many entries each exchange carried. */
  sizes: number[] = [];
  calls = 0;
  port = 0;
  private server: Server = http.createServer((request, response) => void this.serve(request, response));
  async start() { await new Promise<void>((done) => this.server.listen(0, "127.0.0.1", done)); this.port = (this.server.address() as AddressInfo).port; return this; }
  get url() { return `http://127.0.0.1:${this.port}`; }
  stop() { this.server.closeAllConnections(); this.server.close(); }
  private async serve(request: http.IncomingMessage, response: http.ServerResponse) {
    if (!this.online) return void request.socket.destroy();
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    this.calls++;
    let answer: Response;
    try {
      const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
      answer = Response.json(request.url === "/api/local-hub/pair" ? await pairHub(pairHubSchema.parse(body), randomUUID(), this.url) : await syncHub(await hubOf(request.headers.authorization ?? null), syncSchema.parse(body)));
    } catch (error) { answer = handleApiError(error); }
    const { operations = [] } = (() => { try { return JSON.parse(Buffer.concat(parts).toString("utf8")) as { operations?: unknown[] }; } catch { return {}; } })();
    if (operations.length) this.sizes.push(operations.length);
    if (this.tooSlow > 0 && operations.length) { this.tooSlow--; return void response.writeHead(504).end("An error occurred with your deployment"); }
    if (this.loseAnswers > 0 && request.url !== "/api/local-hub/pair") { this.loseAnswers--; return void request.socket.destroy(); }
    response.writeHead(answer.status, { "Content-Type": "application/json" }).end(await answer.text());
  }
}

let bundle: Promise<string> | undefined;
export const bundleHub = () => (bundle ??= (async () => { const file = path.join(mkdtempSync(path.join(os.tmpdir(), "hub-bundle-")), "hub.cjs"); await buildHub(file); return file; })());

export class HubProcess {
  folder = mkdtempSync(path.join(os.tmpdir(), "hub-data-"));
  port = 0;
  consolePort = 0;
  hubId = "";
  ca = "";
  startMs = 0;
  process: ChildProcess | null = null;
  log = "";
  /** The program to run: made from this code, or one that was installed. */
  constructor(public program: { node: string; file: string } | null = null) {}

  async start() {
    if (!this.port) {
      this.port = await freePort();
      this.consolePort = await freePort();
      writeFileSync(path.join(this.folder, "config.json"), JSON.stringify({ name: "Test Hub", port: this.port, consolePort: this.consolePort }));
    }
    const { node, file } = this.program ?? { node: process.execPath, file: await bundleHub() };
    const started = performance.now();
    this.process = spawn(node, ["--no-warnings", file, "run", "--data", this.folder], { stdio: ["ignore", "pipe", "pipe"] });
    for (const stream of [this.process.stdout!, this.process.stderr!]) stream.on("data", (text) => { this.log += text; });
    await until(() => this.ask("state").catch(() => null), `Hub to start (${this.log})`, 30_000);
    this.startMs = Math.round(performance.now() - started);
    return this;
  }
  async ask<T = Record<string, never>>(action: string, body: object = {}): Promise<T> {
    const response = await fetch(`http://127.0.0.1:${this.consolePort}/api/${action}`, { method: "POST", headers: { "x-tableos-console": "1", Connection: "close" }, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data as T;
  }
  async pair(cloud: Cloud, manager: HubManager) {
    const { code } = await createHubCode(manager);
    await this.ask("pair", { url: cloud.url, code, name: "Test Hub" });
    const row = await prisma.localHub.findUniqueOrThrow({ where: { activeFor: manager.restaurantId } });
    this.hubId = row.id;
    this.ca = await certificateOf(row.id);
    return row;
  }
  sync = () => this.ask<{ state: string; pending: number; review: number; cash: number }>("sync");
  /** Like a power cut: the process gets no chance to tidy up. */
  async kill() { const { process: p } = this; if (!p) return; const gone = new Promise((done) => p.once("exit", done)); p.kill("SIGKILL"); await gone; this.process = null; }
  /** The way the Stop button ends it. */
  async stop() { const { process: p } = this; if (!p) return; const gone = new Promise((done) => p.once("exit", done)); await this.ask("stop"); await gone; this.process = null; }
  async remove() { await this.kill(); rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  logFile = () => { try { return readFileSync(path.join(this.folder, "hub.log"), "utf8"); } catch { return ""; } };
}

export function newKey(): DeviceKey {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const key = createPrivateKey({ key: privateKey.export({ format: "jwk" }), format: "jwk" });
  return { deviceId: createHash("sha256").update(`${x}.${y}`).digest("hex").slice(0, 32), publicKey: { kty: "EC", crv: "P-256", x, y }, sign: async (data) => sign("sha256", data, { key, dsaEncoding: "ieee-p1363" }).toString("base64url") };
}

/** One device. It trusts only the certificate that the cloud published for this Hub. */
export class TestDevice {
  link: HubLink;
  events: HubEvent[] = [];
  key = newKey();
  private raw: WebSocket[] = [];
  constructor(private hub: HubProcess, private cloudUrl: string, private userId: string | null, options: { ca?: string; origin?: string } = {}) {
    this.link = new HubLink({
      key: this.key, appVersion: "test", changed: () => {}, event: (event) => this.events.push(event),
      pass: () => this.pass,
      open: (url) => { const socket = new WebSocket(url, { ca: options.ca ?? hub.ca, origin: options.origin ?? cloudUrl }); this.raw.push(socket); return socket as unknown as ReturnType<ConstructorParameters<typeof HubLink>[0]["open"]>; },
    });
  }
  pass: string | null = null;
  get state(): LinkState { return this.link.state; }
  get board() { return this.state.board!; }
  async open(target: Partial<{ hubId: string; addresses: string[] }> = {}) {
    if (this.userId) this.pass = passFor(await prisma.localHub.findUniqueOrThrow({ where: { id: this.hub.hubId } }), this.userId).pass;
    this.link.start({ hubId: this.hub.hubId, addresses: ["127.0.0.1"], port: this.hub.port, ...target });
    await until(() => !["CONNECTING", "OFF"].includes(this.state.phase), "device to reach the Hub");
    return this;
  }
  async join(name: string, type: DeviceType, code?: string) { await this.open(); await this.link.pair({ name, type, code }); return this; }
  ready = () => until(() => this.state.phase === "READY", "device to be ready");
  /** The cable is pulled: no goodbye. */
  cut() { for (const socket of this.raw) socket.terminate(); }
  close() { this.link.stop(); this.cut(); }
}

export const fingerprintOf = (pem: string) => new X509Certificate(pem).fingerprint256;

/* A restaurant to play with. */

export interface World { id: string; owner: HubManager; people: Record<"CASHIER" | "CASHIER2" | "WAITER" | "KITCHEN", string>; grill: string; bar: string; burger: string; juice: string; tables: Record<string, string>; chicken: string }

export const actor = (role: "OWNER" | "CASHIER" | "WAITER", userId: string, restaurantId: string): HubManager => ({ ...roleAccess(role), userId, email: "t@example.test", name: role, authMode: "traditional", restaurantId, restaurantSlug: null, restaurantName: null });

export async function world(tag: string): Promise<World> {
  const { restaurant, owner } = await createWorkspace(prisma, `${tag}-${randomUUID().slice(0, 6)}`);
  const restaurantId = restaurant.id;
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { taxRate: 0, serviceChargeRate: 0 } });
  const person = async (name: string, role: "CASHIER" | "WAITER" | "KITCHEN") => (await prisma.user.create({ data: { restaurantId, name, role, email: `${randomUUID()}@example.test`, passwordHash: "x" } })).id;
  const station = async (code: string) => (await prisma.kitchenStation.create({ data: { restaurantId, name: code, code } })).id;
  const [grillId, barId] = [await station("GRILL"), await station("BAR")];
  const category = await prisma.menuCategory.create({ data: { restaurantId, name: "Food" } });
  const dish = async (name: string, basePrice: number, kitchenStationId: string) => (await prisma.menuItem.create({ data: { restaurantId, categoryId: category.id, kitchenStationId, name, basePrice } })).id;
  const [burger, juice] = [await dish("Burger", 500, grillId), await dish("Juice", 200, barId)];
  const tables: Record<string, string> = {};
  for (let i = 1; i <= 9; i++) tables[`T-0${i}`] = (await prisma.table.create({ data: { restaurantId, number: `T-0${i}` } })).id;
  const chicken = (await prisma.ingredient.create({ data: { restaurantId, name: "Chicken", baseUnit: "g", purchaseUnit: "kg", averageCost: 1, minimumStock: 1000 } })).id;
  await prisma.ingredientBatch.create({ data: { restaurantId, ingredientId: chicken, received: 100_000, remaining: 100_000, unitCost: 1 } });
  await prisma.recipe.create({ data: { restaurantId, name: "Burger", menuItemId: burger, lines: { create: { ingredientId: chicken, quantity: 100, unit: "g" } } } });
  await prisma.inventorySettings.create({ data: { restaurantId, enabled: true, enabledAt: new Date(0) } });
  await prisma.financeSettings.create({ data: { restaurantId, activatedAt: new Date(0) } });
  const { ensureChart } = await import("@/services/finance/ledger.service");
  await ensureChart(prisma, restaurantId);
  return { id: restaurantId, owner: actor("OWNER", owner.id, restaurantId), people: { CASHIER: await person("Cora Cashier", "CASHIER"), CASHIER2: await person("Cem Cashier", "CASHIER"), WAITER: await person("Will Waiter", "WAITER"), KITCHEN: await person("Kim Cook", "KITCHEN") }, grill: grillId, bar: barId, burger, juice, tables, chicken };
}


export const cash = (amount: number): CashTaken => ({ ...NO_CASH, tenders: [{ method: "CASH", amount }], cashReceived: amount });
/** A sale built by the till's own code, as the till would save it. */
export function makeSale(a: World, data: PosData, deviceId: string, items: { dish: "burger" | "juice"; quantity: number }[], extra: { table?: string; pay?: number } = {}): LocalSale {
  const lines = items.map(({ dish, quantity }) => { const found = data.dishes.find((d) => d.id === a[dish])!; return { key: found.id, menuItemId: found.id, name: found.name, options: "", notes: "", quantity, unitPrice: found.basePrice, modifierIds: [] as string[] }; });
  const total = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const orderType = extra.table ? "DINE_IN" : "TAKEAWAY";
  const cart = { ...emptyCart(orderType), tableId: extra.table ? a.tables[extra.table] : null };
  const draft: PosDraft = { orderType, tableId: extra.table ? a.tables[extra.table] : undefined, guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, notes: "", items: lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity, modifierIds: [] })) };
  return newLocalSale({ data, deviceId }, { cart, draft, lines: lines as never, totals: { subtotal: total, discount: 0, tax: 0, serviceCharge: 0, deliveryFee: 0, total } as never, payment: extra.pay ? cash(extra.pay) : NO_CASH, withOffers: false });
}

export async function endWorlds(worlds: World[]) {
  const where = { restaurantId: { in: worlds.map((w) => w.id) } };
  await prisma.recipe.deleteMany({ where });
  await prisma.journalEntry.deleteMany({ where });
  await prisma.restaurant.deleteMany({ where: { id: { in: worlds.map((w) => w.id) } } });
  await prisma.$disconnect();
}
