import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { networkInterfaces, hostname } from "node:os";
import { join, resolve } from "node:path";
import { X509Certificate } from "node:crypto";
import type { HubHealth } from "@/lib/local-hub/cloud-protocol";
import { HUB_PORT } from "@/lib/local-hub/model";
import type { HubStatus } from "@/lib/local-hub/protocol";
import { HUB_RELEASE } from "@/lib/local-hub/release";
import { Backups, newRecoveryCode } from "./backup";
import { isPrivateName } from "@/lib/local-hub/address";
import { createAuthority, createServerCertificate, fingerprint, needsRenewal, type Identity } from "./certificate";
import { callCloud, CloudSync } from "./cloud";
import { Devices } from "./devices";
import { Engine } from "./engine";
import { powershell, Printers, windowsPrinters } from "./printers";
import { Problem } from "./problem";
import { SecretFile, writeSafely, type Secrets } from "./secrets";
import { DeviceServer } from "./server";
import { Store } from "./store";

export const VERSION = HUB_RELEASE.version;
export interface Config { name: string; port: number; consolePort: number; backupFolder: string | null }

/** Virtual machines and VPNs can add many. The cloud takes no more than this. */
const MAX_ADDRESSES = 12;
/** The addresses other devices can use, the computer's own network name last. */
export function localAddresses() {
  const found = Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((a) => a.family === "IPv4" && !a.internal && isPrivateName(a.address) && !a.address.startsWith("169.254."));
  const host = hostname().toLowerCase().replace(/[^a-z0-9-]/g, "");
  return [...new Set([...found.map((a) => a.address).sort((a, b) => Number(b.startsWith("192.168.")) - Number(a.startsWith("192.168."))).slice(0, MAX_ADDRESSES - 1), ...(host ? [`${host}.local`] : [])])];
}

/** Names this computer and folder, so that a copy of the Hub on another computer is noticed. */
async function instanceOf(folder: string) {
  const machine = process.platform === "win32"
    ? await powershell(["-Command", "(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography').MachineGuid"]).catch(() => hostname())
    : existsSync("/etc/machine-id") ? readFileSync("/etc/machine-id", "utf8") : hostname();
  return createHash("sha256").update(`${machine.trim()}|${resolve(folder).toLowerCase()}`).digest("hex").slice(0, 32);
}

const WAITING_BACKUP_MS = 5 * 60_000;
/** What a phone or computer shows in its list of trusted certificates. */
const AUTHORITY_NAME = "TableOS Restaurant Hub";
const DEFAULTS: Config = { name: "Local Hub", port: HUB_PORT, consolePort: HUB_PORT - 1, backupFolder: null };
export function readConfig(folder: string): Config {
  const path = join(folder, "config.json");
  return { ...DEFAULTS, ...(existsSync(path) ? (JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) as Partial<Config>) : {}) };
}

export class Hub {
  readonly version = VERSION;
  readonly startedAt = new Date().toISOString();
  readonly engine: Engine;
  readonly devices: Devices;
  readonly printers: Printers;
  readonly backups: Backups;
  readonly cloud: CloudSync;
  readonly server: DeviceServer;
  private file: SecretFile;
  private timers: NodeJS.Timeout[] = [];
  private checked = { at: new Date().toISOString(), message: null as string | null };
  private leaf: Identity;
  addresses = localAddresses();

  private constructor(readonly folder: string, public config: Config, readonly store: Store, private secrets: Secrets | null, private authority: Identity, readonly instanceId: string) {
    this.file = new SecretFile(folder);
    this.engine = new Engine(store);
    this.printers = new Printers(store, this.engine, folder);
    this.backups = new Backups(store, () => this.secrets, config.backupFolder, folder);
    this.leaf = this.makeLeaf();
    this.cloud = new CloudSync(this.engine, () => this.secrets && { url: this.secrets.cloudUrl, hubId: this.secrets.hubId, token: this.secrets.token }, {
      instanceId, health: () => this.health(), devices: () => this.devices.list(),
      self: () => ({ version: VERSION, name: this.config.name, addresses: this.addresses, port: this.config.port, certificate: this.authority.cert }),
    });
    this.devices = new Devices(store, this.engine, () => ({ hubId: this.hubId, passKey: createHash("sha256").update(this.secrets?.token ?? randomBytes(32)).digest("hex") }), () => this.server.connected());
    this.server = new DeviceServer(this, this.leaf);
    this.cloud.on("revoked", (ids) => { for (const id of this.devices.revokeFromCloud(ids)) this.server.disconnect(id, "REVOKED", "Access for this device was taken away online."); });
  }

  static async start(folder: string) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const config = readConfig(folder);
    const store = new Store(join(folder, "hub.db"));
    const secrets = new SecretFile(folder).read();
    const hub = new Hub(folder, config, store, secrets, secrets?.authority ?? createAuthority(AUTHORITY_NAME), await instanceOf(folder));
    await hub.server.listen(config.port);
    store.log("HUB", `Started, version ${VERSION}`);
    hub.cloud.start();
    hub.printers.run();
    hub.timers = [setInterval(() => hub.lookAround(), 20_000), setInterval(() => hub.hourly(), 3_600_000), setInterval(() => hub.saveWaiting(), WAITING_BACKUP_MS)];
    setTimeout(() => hub.hourly(true), 30_000).unref();
    return hub;
  }

  get hubId() { return this.secrets?.hubId ?? "unpaired"; }
  get name() { return this.config.name; }
  get paired() { return this.secrets && { restaurant: this.secrets.restaurantName, cloudUrl: this.secrets.cloudUrl, recoveryCode: this.secrets.recoveryCode, hubId: this.secrets.hubId }; }
  get certificate() { return this.authority.cert; }
  allowsOrigin(origin: string | undefined) { return !!origin && !!this.secrets?.origins.includes(origin); }

  /** The chain goes along, so that a device which knows only the authority can follow it. */
  private makeLeaf(): Identity { const leaf = createServerCertificate(this.authority, [...this.addresses, "127.0.0.1", "localhost"]); return { ...leaf, cert: `${leaf.cert.trim()}\n${this.authority.cert}` }; }
  /** The router may give this computer another address at any time. */
  private lookAround() {
    const now = localAddresses();
    const moved = now.join() !== this.addresses.join();
    if (moved) { this.store.log("NETWORK", `This computer's address is now ${now[0] ?? "unknown"}`); this.addresses = now; }
    if (moved || needsRenewal(this.leaf, [...this.addresses, "127.0.0.1", "localhost"])) { this.leaf = this.makeLeaf(); this.server.useIdentity(this.leaf); }
    if (moved) this.cloud.nudge();
  }
  private hourly(onlyIfOld = false) {
    const message = this.store.check();
    this.checked = { at: new Date().toISOString(), message };
    if (message) { this.store.log("ERROR", "The Hub's data file is damaged. Make no changes and restore a backup."); return; }
    this.store.tidy();
    const last = this.backups.last();
    if (this.secrets && (!onlyIfOld || !last || Date.now() - Date.parse(last) > 3_600_000)) try { this.backups.make(); } catch { /* Shown in the status. */ }
  }

  /** While only this computer knows what happened, an hour between two backups would be too long. */
  private saveWaiting() {
    if (!this.secrets || this.checked.message || !this.engine.counts().pending || !this.backups.isBehind) return;
    try { this.backups.make(); } catch { /* Shown in the status. */ }
  }
  useBackupFolder(folder: string | null) { this.backups.moveTo(folder); this.saveConfig({ backupFolder: folder }); return this.backups.status(); }

  async pair(cloudUrl: string, code: string, name: string) {
    const url = new URL(cloudUrl);
    const isTest = ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !isTest) throw new Problem("NOT_SECURE", "The address of TableOS must start with https://");
    const hubId = randomUUID(), token = randomBytes(32).toString("base64url");
    const answer = await callCloud<{ restaurantId: string; restaurantName: string; origins: string[] }>(url.origin, "/api/local-hub/pair", { code, hubId, token, instanceId: this.instanceId, name, certificate: this.authority.cert, version: VERSION, addresses: this.addresses, port: this.config.port });
    const waiting = this.engine.counts();
    if (this.secrets && this.secrets.restaurantId !== answer.restaurantId && waiting.pending + waiting.review > 0) throw new Problem("WORK_WAITING", `This Hub still holds ${waiting.pending + waiting.review} entries of ${this.secrets.restaurantName}. Let them reach the cloud first.`);
    const secrets: Secrets = { hubId, cloudUrl: url.origin, origins: [...new Set([url.origin, ...answer.origins])], restaurantId: answer.restaurantId, restaurantName: answer.restaurantName, token, authority: this.authority, recoveryCode: this.secrets?.recoveryCode ?? newRecoveryCode() };
    this.file.write(secrets);
    this.secrets = secrets;
    this.saveConfig({ name });
    this.store.log("HUB", `Connected to ${answer.restaurantName}`);
    this.cloud.start();
    return this.cloud.now();
  }
  saveConfig(change: Partial<Config>) { this.config = { ...this.config, ...change }; writeSafely(join(this.folder, "config.json"), JSON.stringify(this.config, null, 2)); }
  /** Two managers opening the page at once should not start Windows' slow printer list twice. */
  private names = { at: 0, list: [] as string[] };
  async windowsPrinters() { if (Date.now() - this.names.at > 60_000) this.names = { at: Date.now(), list: await windowsPrinters() }; return this.names.list; }

  private counts() { const all = this.devices.list(); return { total: all.filter((d) => d.status !== "REVOKED").length, online: all.filter((d) => d.online && d.status === "TRUSTED").length, pending: all.filter((d) => d.status === "PENDING").length, kitchen: all.filter((d) => d.online && d.status === "TRUSTED" && d.type === "KITCHEN").length }; }
  private health(): Omit<HubHealth, "resting"> {
    const devices = this.counts(), work = this.engine.counts();
    return { startedAt: this.startedAt, ...work, databaseOk: !this.checked.message, databaseBytes: this.store.size(), freeBytes: this.store.free(), lastBackupAt: this.backups.last(), devicesOnline: devices.online, kitchensOnline: devices.kitchen, printers: this.printers.list().length, printProblems: this.printers.problems() };
  }
  status(): HubStatus {
    return {
      hubId: this.hubId, name: this.name, version: VERSION, latest: this.cloud.latestVersion, startedAt: this.startedAt, now: new Date().toISOString(), addresses: this.addresses, port: this.config.port, cloud: this.cloud.link(), devices: this.counts(),
      database: { ok: !this.checked.message, sizeBytes: this.store.size(), freeBytes: this.store.free(), checkedAt: this.checked.at, message: this.checked.message }, backup: this.backups.status(),
      certificate: { fingerprint: fingerprint(this.authority.cert), expiresAt: new Date(new X509Certificate(this.leaf.cert).validTo).toISOString(), authorityExpiresAt: new Date(new X509Certificate(this.authority.cert).validTo).toISOString() }, memoryBytes: process.memoryUsage().rss,
    };
  }

  async stop() {
    this.timers.forEach(clearInterval);
    this.printers.stop();
    await this.server.close();
    await this.cloud.stop();
    this.store.log("HUB", "Stopped");
    this.store.close();
  }
}
