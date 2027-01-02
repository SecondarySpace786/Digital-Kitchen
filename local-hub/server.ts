import { randomBytes } from "node:crypto";
import https from "node:https";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { WebSocket, WebSocketServer } from "ws";
import { PROTOCOL, type HubEvent } from "@/lib/local-hub/model";
import { authSchema, pairSchema, requests, type Push, type Replies, type Reply, type RequestData, type RequestType } from "@/lib/local-hub/protocol";
import { can } from "@/lib/access";
import { posPermissions } from "@/lib/pos/permissions";
import type { LocalSale } from "@/lib/offline/records";
import type { Identity } from "./certificate";
import type { Caller } from "./engine";
import type { Hub } from "./hub";
import { Problem } from "./problem";
import { DiskFullError } from "./store";

const MAX_MESSAGE = 512 * 1024;
const MAX_CONNECTIONS = 120;
const QUIET_MS = 15_000;
const HEARTBEAT_MS = 15_000;
const PER_SECOND = 40;

interface Line { socket: WebSocket; address: string; nonce: string; deviceId: string | null; pass: string | null; alive: boolean; budget: number }
type Handler<T extends RequestType> = (caller: Caller & { supervisor: boolean }, data: z.output<(typeof requests)[T]>) => Replies[T] | Promise<Replies[T]>;

const ADMIN = new Set<RequestType>(["status", "devices", "device.update", "code.create", "logs", "printer.save", "printer.remove", "printer.test", "backup"]);

const isSupervisorRole = (role: string) => role === "OWNER" || role === "MANAGER";

/** The only part of the Hub that other devices can reach. */
export class DeviceServer {
  private server: https.Server;
  private sockets: WebSocketServer;
  private lines = new Set<Line>();
  private heart: NodeJS.Timeout;

  constructor(private hub: Hub, identity: Identity) {
    this.server = https.createServer({ cert: identity.cert, key: identity.key, minVersion: "TLSv1.2" }, (request, response) => this.page(request, response));
    this.server.maxConnections = 400;
    this.server.headersTimeout = 10_000;
    this.sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE, perMessageDeflate: false });
    this.server.on("upgrade", (request, socket, head) => {
      const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      if (request.url !== "/ws") return refuse("404 Not Found");
      if (!this.hub.allowsOrigin(request.headers.origin)) return refuse("403 Forbidden");
      if (this.lines.size >= MAX_CONNECTIONS) return refuse("503 Service Unavailable");
      this.sockets.handleUpgrade(request, socket, head, (ws) => this.accept(ws, request));
    });
    hub.engine.on("event", (event) => this.tell(event));
    hub.cloud.on("changed", (cloud) => this.broadcast({ push: "cloud", cloud }));
    hub.printers.on("jobs", (jobs) => this.broadcast({ push: "jobs", jobs }, (c) => can(c.access, "payments.process", "orders.create", "kitchen.view")));
    this.heart = setInterval(() => this.beat(), HEARTBEAT_MS);
    this.heart.unref();
  }

  listen(port: number) { return new Promise<void>((done, fail) => { this.server.once("error", fail); this.server.listen(port, "0.0.0.0", () => { this.server.off("error", fail); this.server.on("error", (e) => this.hub.store.log("ERROR", e.message)); done(); }); }); }
  useIdentity(identity: Identity) { this.server.setSecureContext({ cert: identity.cert, key: identity.key, minVersion: "TLSv1.2" }); }
  async close() { clearInterval(this.heart); for (const line of this.lines) this.end(line, "STOPPED", "The Local Hub was stopped."); this.sockets.close(); this.server.closeAllConnections(); await new Promise<void>((done) => this.server.close(() => done())); }
  connected() { const found = new Map<string, string>(); for (const line of this.lines) if (line.deviceId) found.set(line.deviceId, line.address); return found; }

  /** Opening the Hub's address in a browser answers two questions at once: is it reachable, and is it trusted. */
  private page(request: IncomingMessage, response: ServerResponse) {
    const { origin } = request.headers;
    response.setHeader("Cache-Control", "no-store").setHeader("X-Content-Type-Options", "nosniff");
    if (origin && this.hub.allowsOrigin(origin)) response.setHeader("Access-Control-Allow-Origin", origin).setHeader("Vary", "Origin");
    if (request.method === "OPTIONS") {
      if (request.headers["access-control-request-private-network"]) response.setHeader("Access-Control-Allow-Private-Network", "true");
      return void response.writeHead(204).end();
    }
    if (request.method !== "GET") return void response.writeHead(405).end();
    if (request.url === "/hello") return void response.setHeader("Content-Type", "application/json").end(JSON.stringify({ hubId: this.hub.hubId, name: this.hub.name, version: this.hub.version, protocol: PROTOCOL }));
    if (request.url !== "/") return void response.writeHead(404).end();
    response.setHeader("Content-Type", "text/html; charset=utf-8").setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    const safe = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    response.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>TableOS Local Hub</title><body style="font:16px/1.5 system-ui;display:grid;place-items:center;min-height:90vh;margin:0;background:#f8f7f4;color:#18181b"><main style="max-width:26rem;padding:2rem;background:#fff;border-radius:1rem;border:1px solid #e4e4e7;margin:1rem"><h1 style="font-size:1.25rem;margin:0 0 .5rem">✓ This device reaches the Local Hub</h1><p>${safe(this.hub.name)} is running, and this device trusts it. Go back to TableOS and connect.</p></main></body></html>`);
  }

  private accept(socket: WebSocket, request: IncomingMessage) {
    const line: Line = { socket, address: (request.socket.remoteAddress ?? "").replace(/^::ffff:/, ""), nonce: randomBytes(24).toString("base64url"), deviceId: null, pass: null, alive: true, budget: PER_SECOND * 2 };
    this.lines.add(line);
    const silent = setTimeout(() => { if (!line.deviceId) this.end(line, "SILENT", "This device did not say who it is."); }, QUIET_MS);
    silent.unref();
    socket.on("pong", () => { line.alive = true; });
    socket.on("close", () => {
      clearTimeout(silent);
      this.lines.delete(line);
      if (line.deviceId && !this.connected().has(line.deviceId)) { this.hub.devices.seen(line.deviceId); this.hub.store.log("DEVICE", `${this.hub.devices.get(line.deviceId)?.name} disconnected`, line.deviceId); }
    });
    socket.on("error", () => socket.terminate());
    socket.on("message", (raw, binary) => void this.hear(line, binary ? "" : raw.toString()));
    this.push(line, { push: "hello", protocol: PROTOCOL, hubId: this.hub.hubId, name: this.hub.name, version: this.hub.version, nonce: line.nonce, addresses: this.hub.addresses });
  }
  private push(line: Line, message: Push | Reply) { if (line.socket.readyState === WebSocket.OPEN) line.socket.send(JSON.stringify(message)); }
  private end(line: Line, code: string, message: string) { this.push(line, { push: "bye", code, message }); line.socket.close(4000, code); const timer = setTimeout(() => line.socket.terminate(), 1500); timer.unref(); }

  private beat() {
    for (const line of this.lines) {
      if (!line.alive) { line.socket.terminate(); continue; }
      line.alive = false;
      line.socket.ping();
    }
  }

  private caller(line: Line) {
    const device = line.deviceId ? this.hub.devices.get(line.deviceId) : null;
    if (!device) throw new Problem("NOT_CONNECTED", "Say who you are first.");
    return this.hub.devices.caller(device, line.pass);
  }

  /** Sends what happened to each device, cut to what it may see. */
  private tell(event: HubEvent) {
    for (const line of this.lines) {
      if (!line.deviceId) continue;
      const caller = this.caller(line);
      if (caller.device.status !== "TRUSTED") continue;
      const board = this.hub.engine.view(caller, { epoch: "", seq: 0, orders: event.orders ?? [], tables: event.tables ?? [], requests: event.request ? [event.request] : [] });
      const { sale, ...rest } = event;
      const own = sale && (event.deviceId === line.deviceId || caller.supervisor || can(caller.access, "payments.process", "orders.create"));
      this.push(line, { push: "event", event: { ...rest, ...(event.orders ? { orders: board.orders } : {}), ...(event.tables ? { tables: board.tables } : {}), request: board.requests[0], ...(own ? { sale } : {}) } });
    }
  }
  private broadcast(message: Push, may: (caller: Caller) => boolean = () => true) { for (const line of this.lines) { if (!line.deviceId) continue; const caller = this.caller(line); if (caller.device.status === "TRUSTED" && may(caller)) this.push(line, message); } }

  disconnect(deviceId: string, code = "DISCONNECTED", message = "A manager disconnected this device.") { for (const line of this.lines) if (line.deviceId === deviceId) this.end(line, code, message); }

  private async hear(line: Line, raw: string) {
    let id = "";
    try {
      line.budget -= 1;
      if (line.budget < 0) throw new Problem("TOO_FAST", "This device sends too much. Wait a moment.");
      setTimeout(() => { line.budget = Math.min(line.budget + 1, PER_SECOND * 2); }, 1000).unref();
      const message = JSON.parse(raw) as { id?: unknown; type?: unknown; data?: unknown };
      id = String(message.id ?? "").slice(0, 64);
      this.push(line, { re: id, ok: true, data: await this.answer(line, String(message.type), message.data ?? {}) });
    } catch (error) {
      const known = error instanceof Problem || error instanceof DiskFullError;
      if (!known && !(error instanceof z.ZodError) && !(error instanceof SyntaxError)) this.hub.store.log("ERROR", `${(error as Error).message}`.slice(0, 300), line.deviceId);
      this.push(line, { re: id, ok: false, error: error instanceof Problem ? { code: error.code, message: error.message, details: error.details } : error instanceof DiskFullError ? { code: "DISK_FULL", message: error.message } : error instanceof z.ZodError ? { code: "INVALID", message: error.issues[0]?.message ?? "This request cannot be read." } : { code: "FAILED", message: "The Local Hub could not do this. Nothing was saved." } });
    }
  }

  private async answer(line: Line, type: string, data: unknown): Promise<unknown> {
    const { devices, store } = this.hub;
    if (type === "pair") {
      const input = pairSchema.parse(data);
      const device = devices.pair(input, line.address);
      return { device };
    }
    if (type === "auth") {
      const input = authSchema.parse(data);
      const device = devices.authenticate(input.deviceId, line.nonce, input.signature, input.appVersion);
      const first = !this.connected().has(device.id);
      line.deviceId = device.id;
      line.pass = input.pass ?? null;
      if (first) { store.log("DEVICE", `${device.name} connected`, device.id); this.hub.cloud.nudge(); }
      const caller = this.caller(line);
      const self = { device: caller.device, person: caller.person && { id: caller.person.id, name: caller.person.name, role: caller.person.role }, supervisor: caller.supervisor };
      return { self, cloud: this.hub.cloud.link(), board: device.status === "TRUSTED" ? this.hub.engine.view(caller, this.hub.engine.board()) : null };
    }
    if (!Object.hasOwn(requests, type)) throw new Problem("UNKNOWN", "This Local Hub is older than the app. Update it.");
    const name = type as RequestType;
    const caller = this.caller(line);
    if (caller.device.status !== "TRUSTED" && name !== "ping") throw new Problem("PENDING", "A manager has to approve this device first.");
    if (ADMIN.has(name) && !caller.supervisor) throw new Problem("FORBIDDEN", "Only the owner or a manager who is signed in can do this.");
    return (this.handlers[name] as Handler<RequestType>)(caller, requests[name].parse(data) as never);
  }

  private handlers: { [T in RequestType]: Handler<T> } = {
    ping: () => ({ at: new Date().toISOString() }),
    board: (caller) => this.hub.engine.view(caller, this.hub.engine.board()),
    setup: (caller) => {
      const { engine } = this.hub;
      const { setup } = engine;
      const sells = can(caller.access, "orders.create", "payments.process", "orders.approve");
      const menu = sells ? engine.till() : setup && { ...setup.till, dishes: [], combos: [], popularIds: [] };
      // The cloud's copy belongs to nobody in particular.
      const till = menu && { ...menu, viewerId: caller.person?.id ?? "", user: { name: caller.person?.name ?? caller.device.name }, permissions: posPermissions(caller.access), supervisor: isSupervisorRole(caller.access.role) };
      return { setup: setup && till && { till, stations: setup.stations, zonesLayout: setup.zonesLayout, stationOf: setup.stationOf, staff: setup.staff.map((p) => ({ id: p.id, name: p.name, role: p.role })) }, stock: can(caller.access, "inventory.view") ? engine.stock() : [], stations: setup?.stations ?? [] };
    },
    sell: (caller, data) => this.hub.engine.sell(caller, data as RequestData<"sell"> & { sale: LocalSale }),
    "sale.status": (_, { ids }) => this.hub.engine.saleStates(ids),
    "order.move": (caller, data) => this.hub.engine.move(caller, data),
    "step.status": (_, { ids }) => this.hub.engine.stepStates(ids),
    "order.received": (caller, { orderIds }) => this.hub.engine.received(caller, orderIds),
    "table.set": (caller, data) => this.hub.engine.setTable(caller, data),
    "request.create": (caller, data) => this.hub.engine.createRequest(caller, data),
    "request.move": (caller, data) => this.hub.engine.moveRequest(caller, data),
    print: (caller, { op, what, printerId, again }) => {
      const byName = caller.person?.name ?? caller.device.name;
      if (again && !caller.supervisor && !can(caller.access, "payments.refund", "orders.cancel")) throw new Problem("FORBIDDEN", "A manager must allow a second copy.");
      if (again) this.hub.store.log("PRINTER", `${byName} asked for a copy`, caller.device.id);
      if (what.kind === "receipt") {
        if (!can(caller.access, "payments.process")) throw new Problem("FORBIDDEN", "Your role cannot print receipts.");
        return { jobs: this.hub.printers.receipt(op, what.slip, byName, { saleId: what.saleId, printerId, again }) };
      }
      const order = this.hub.engine.order(what.orderId);
      if (!order) throw new Problem("ORDER_NOT_FOUND", "The Local Hub does not know this order.");
      return { jobs: this.hub.printers.ticket(order, again ? { op, byName } : null, printerId) };
    },
    nudge: () => { this.hub.cloud.nudge(); return { ok: true }; },
    status: () => this.hub.status(),
    devices: () => this.hub.devices.list(),
    "device.update": (caller, data) => {
      const device = this.hub.devices.update(data, caller.person!.name);
      if (data.action === "revoke") this.disconnect(device.id, "REVOKED", "Access for this device was taken away.");
      else if (data.action !== "save" || device.online) this.disconnect(device.id, data.action === "disconnect" ? "DISCONNECTED" : "CHANGED", data.action === "disconnect" ? "A manager disconnected this device." : "A manager changed this device.");
      return device;
    },
    "code.create": (caller, data) => this.hub.devices.createCode({ ...data, userId: data.userId ?? null }, caller.person!.name),
    logs: (_, { deviceId, before }) => this.hub.store.logs(deviceId ?? null, before ?? null),
    sync: () => this.hub.cloud.now(),
    printers: async (caller) => ({ printers: this.hub.printers.list(), jobs: this.hub.printers.jobs(), windows: caller.supervisor ? await this.hub.windowsPrinters() : [] }),
    "printer.save": (_, data) => this.hub.printers.save(data),
    "printer.remove": (_, { printerId }) => { this.hub.printers.remove(printerId); return { ok: true }; },
    "printer.test": (caller, { printerId }) => this.hub.printers.test(printerId, caller.person!.name),
    "job.retry": (caller, { jobId }) => {
      if (!can(caller.access, "payments.process", "kitchen.cook")) throw new Problem("FORBIDDEN", "Your role cannot print again.");
      return this.hub.printers.retry(jobId, caller.person?.name ?? caller.device.name);
    },
    backup: () => this.hub.backups.make(),
  };
}
