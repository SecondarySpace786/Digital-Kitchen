import { EventEmitter } from "node:events";
import type { HubHealth, SyncInput, SyncResult } from "@/lib/local-hub/cloud-protocol";
import type { CloudLink, HubDevice } from "@/lib/local-hub/model";
import type { Engine, OperationRow } from "./engine";
import { readEntry } from "./entries";
import { applySync } from "./merge";

export interface CloudIdentity { url: string; hubId: string; token: string }
interface Facts { instanceId: string; self: () => { name: string; version: string; addresses: string[]; port: number; certificate: string }; health: () => Omit<HubHealth, "resting">; devices: () => HubDevice[] }

const BATCH = 25;
/** A little more than the cloud gives itself, so that an answer is not given up while it is still on its way. */
const TIMEOUT_MS = 65_000;
/** An exchange that took longer than this carries less next time. */
const SLOW_MS = 20_000;
const MAX_DEVICES = 200;
const SET_ASIDE_MS = 6 * 3_600_000;
const IDLE_MS = 60_000;
const ACTIVE_MS = 15_000;
const NUDGE_GAP_MS = 3000;
const TELL_DEVICES_MS = 60_000;
/** Long enough for the cloud database to go to sleep between two calls, while the restaurant is closed. */
const REST_MS = 10 * 60_000;
const REST_AFTER_MS = 20 * 60_000;

export class CloudError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

export async function callCloud<T>(url: string, path: string, body: object, token?: string): Promise<T> {
  const response = await fetch(new URL(path, url), { method: "POST", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!response.ok || !data) throw new CloudError(response.status, data?.error?.code ?? `HTTP_${response.status}`, data?.error?.message ?? "The cloud did not give a usable answer.");
  return data as T;
}

/** The cloud ran out of time, or was stopped while it worked. It may still have recorded a part. */
const isTooSlow = (error: unknown) => (error instanceof Error && error.name === "TimeoutError") || (error instanceof CloudError && [408, 413, 504].includes(error.status));

/** Every device that may connect, and the most recently removed ones while there is room. */
const tellable = (devices: HubDevice[]) => [...devices].sort((a, b) => Number(a.status === "REVOKED") - Number(b.status === "REVOKED") || (b.lastSeenAt ?? b.registeredAt).localeCompare(a.lastSeenAt ?? a.registeredAt)).slice(0, MAX_DEVICES);

/** Keeps the restaurant and the cloud alike. One exchange at a time, always started from here. */
export class CloudSync extends EventEmitter<{ changed: [CloudLink]; revoked: [string[]] }> {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | null = null;
  private failures = 0;
  private lastStart = 0;
  private amount = BATCH;
  private toldDevices = { at: 0, text: "" };
  private stopped = false;
  private lastWork = Date.now();
  private state: CloudLink["state"] = "UNPAIRED";
  latestVersion: string | null = null;
  lastError: string | null = null;

  constructor(private engine: Engine, private identity: () => CloudIdentity | null, private facts: Facts) {
    super();
    if (identity()) this.state = "OFFLINE";
    engine.on("operation", () => this.soon(150));
  }

  link(): CloudLink { return { state: this.state, lastSyncAt: this.engine.store.meta("lastSyncAt"), ...this.engine.counts() }; }
  private become(state: CloudLink["state"]) {
    if (state !== this.state && this.state !== "UNPAIRED") this.engine.store.log("CLOUD", state === "ONLINE" ? "The cloud can be reached" : state === "OFFLINE" ? `The cloud cannot be reached${this.lastError ? `: ${this.lastError}` : ""}` : `The cloud refuses this Hub (${state})`);
    this.state = state;
    this.emit("changed", this.link());
  }

  start() { this.stopped = false; if (this.identity()) { if (this.state === "UNPAIRED") this.become("OFFLINE"); this.soon(0); } }
  async stop() { this.stopped = true; clearTimeout(this.timer); await this.running; }
  /** Somebody saw a change online, so the Hub looks sooner than it would have. */
  nudge() { this.soon(Math.max(100, this.lastStart + NUDGE_GAP_MS - Date.now())); }
  async now() { clearTimeout(this.timer); await this.exchange(true); return this.link(); }

  private due = 0;
  private soon(ms: number) {
    if (this.stopped || !this.identity()) return;
    const at = Date.now() + (this.failures && ms < 1000 ? Math.max(ms, 1000) : ms);
    if (this.timer && this.due <= at && this.due > Date.now()) return;
    clearTimeout(this.timer);
    this.due = at;
    this.timer = setTimeout(() => void this.exchange(), at - Date.now());
    this.timer.unref();
  }

  private exchange(force = false): Promise<void> {
    if (this.running) return this.running.then(() => (force ? this.exchange() : undefined));
    this.running = this.talk(force).finally(() => { this.running = null; });
    return this.running;
  }

  /** A damaged entry stays in the file and in the count, and is looked at again much later. */
  private setAside(row: OperationRow) {
    const { store } = this.engine;
    if (!row.result) store.log("ERROR", `An entry (${row.kind}) is damaged and cannot be sent. It was kept.`);
    store.run("UPDATE operations SET next_try = ?, result = ? WHERE seq = ?", Date.now() + SET_ASIDE_MS, JSON.stringify({ code: "UNREADABLE", message: "This entry is damaged and was kept." }), row.seq);
  }
  private waiting(force: boolean) {
    return this.engine.store.all<OperationRow>("SELECT * FROM operations WHERE status IN ('PENDING', 'REVIEW') AND (?1 OR next_try <= ?2) ORDER BY seq LIMIT ?3", force ? 1 : 0, Date.now(), this.amount);
  }

  private async talk(force: boolean) {
    const identity = this.identity();
    if (!identity) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.lastStart = Date.now();
    const { engine, facts } = this;
    let next = IDLE_MS;
    try {
      const entries = this.waiting(force).map((row) => ({ row, entry: readEntry(row) }));
      for (const { row, entry } of entries) if (!entry) this.setAside(row);
      const sent = entries.flatMap(({ row, entry }) => (entry ? [row] : []));
      const sentAt = new Date().toISOString();
      const devices = tellable(facts.devices()).map(({ stationIds, address, ...d }) => { void stationIds; void address; return d; });
      const text = JSON.stringify(devices.map((d) => ({ ...d, lastSeenAt: null })));
      const tell = text !== this.toldDevices.text || Date.now() - this.toldDevices.at > TELL_DEVICES_MS;
      if (sent.length || devices.some((d) => d.online) || engine.openOrders().length) this.lastWork = Date.now();
      const resting = Date.now() - this.lastWork > REST_AFTER_MS;
      const body: SyncInput = {
        instanceId: facts.instanceId, ...facts.self(), health: { ...facts.health(), resting }, sentAt,
        operations: entries.flatMap(({ entry }) => (!entry ? [] : [entry.kind === "sale" ? { ...entry, operation: { ...entry.operation, sentAt } } : entry])),
        known: engine.openOrders().flatMap((o) => o.cloudId ?? []).slice(0, 1000), setupHash: engine.store.meta("setupHash"), ...(tell ? { devices } : {}),
      };
      const result = await callCloud<SyncResult>(identity.url, "/api/local-hub/sync", body, identity.token);
      applySync(engine, result, sent);
      engine.store.setMeta("lastSyncAt", new Date().toISOString());
      if (tell) this.toldDevices = { at: Date.now(), text };
      this.latestVersion = result.latestVersion;
      this.amount = Date.now() - this.lastStart > SLOW_MS ? Math.max(1, Math.ceil(sent.length / 2)) : Math.min(BATCH, this.amount * 2);
      this.failures = 0;
      this.lastError = null;
      if (result.revoked.length) this.emit("revoked", result.revoked);
      this.become("ONLINE");
      if (sent.length && this.waiting(false).length) next = 50;
      else if (this.waiting(false).length || sent.length || devices.some((d) => d.online) || engine.openOrders().length) next = ACTIVE_MS;
      else if (resting) next = REST_MS;
    } catch (error) {
      this.failures++;
      if (isTooSlow(error)) this.amount = Math.max(1, Math.floor(this.amount / 2));
      this.lastError = error instanceof CloudError ? error.message : error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error);
      const code = error instanceof CloudError ? error.code : "";
      next = ["REPLACED", "COPY", "REFUSED"].includes(code) ? IDLE_MS : Math.min(3000 * 2 ** Math.min(this.failures - 1, 4), 30_000);
      this.become(code === "REPLACED" || code === "COPY" || code === "REFUSED" ? code : "OFFLINE");
    }
    this.soon(next);
  }
}
