import { applyEvent } from "./board";
import { PROTOCOL, type Board, type CloudLink, type DeviceType, type HubDevice, type HubEvent } from "./model";
import { challenge, type DeviceSelf, type PrintJob, type Push, type Replies, type Reply, type RequestData, type RequestType } from "./protocol";

/** The device's side of the local connection. It knows nothing about browsers, so that it can be tested against a real Hub. */

export interface Socket {
  onopen: ((event: never) => void) | null; onmessage: ((event: { data: unknown }) => void) | null; onclose: ((event: { code: number }) => void) | null; onerror: ((event: never) => void) | null;
  send(text: string): void; close(): void;
}
export interface DeviceKey { deviceId: string; publicKey: { kty: "EC"; crv: "P-256"; x: string; y: string }; sign(data: Uint8Array): Promise<string> }
export interface Target { hubId: string; addresses: string[]; port: number }

export type Phase = "OFF" | "CONNECTING" | "UNREACHABLE" | "OTHER_HUB" | "UNPAIRED" | "PENDING" | "REVOKED" | "OUTDATED" | "READY";
export interface LinkState { phase: Phase; address: string | null; hubName: string | null; hubVersion: string | null; self: DeviceSelf | null; cloud: CloudLink | null; board: Board | null; responseMs: number | null; message: string | null; since: number }

export class HubError extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) { super(message); }
}
/** The Hub was not reached, or its answer was lost. Whether it did the work is unknown, so the same id must be used again. */
export const isLost = (error: unknown) => error instanceof HubError && (error.code === "UNREACHABLE" || error.code === "LOST");

interface Environment { open(url: string): Socket; key: DeviceKey; pass(): string | null; appVersion: string; changed(state: LinkState): void; event?(event: HubEvent): void; moved?(addresses: string[]): void; jobs?(jobs: PrintJob[]): void }

const OPEN_MS = 4000;
const ANSWER_MS = 10_000;
const PING_MS = 10_000;
const waits = [500, 1000, 2000, 4000, 8000, 15_000];
const START: LinkState = { phase: "OFF", address: null, hubName: null, hubVersion: null, self: null, cloud: null, board: null, responseMs: null, message: null, since: 0 };
const hostOf = (address: string) => (address.includes(":") ? `[${address}]` : address);

export class HubLink {
  state = START;
  private target: Target | null = null;
  private socket: Socket | null = null;
  private asked = new Map<string, { done(data: unknown): void; fail(error: HubError): void; timer: ReturnType<typeof setTimeout> }>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private heart: ReturnType<typeof setInterval> | undefined;
  private tries = 0;
  private at = 0;
  private counter = 0;
  private nonce = "";

  constructor(private env: Environment) {}

  private set(change: Partial<LinkState>) {
    this.state = { ...this.state, ...change, since: change.phase && change.phase !== this.state.phase ? Date.now() : this.state.since };
    this.env.changed(this.state);
  }

  start(target: Target) {
    const same = this.target?.hubId === target.hubId && this.target.port === target.port && this.target.addresses.join() === target.addresses.join();
    if (same && this.state.phase !== "OFF") return;
    const other = this.target?.hubId !== target.hubId;
    this.target = target;
    if (!other && this.socket && this.state.phase === "READY") return;
    this.at = 0;
    this.tries = 0;
    if (other) this.set({ ...START, phase: "CONNECTING" });
    this.connect();
  }
  stop() { this.target = null; this.drop(); this.set(START); }
  /** Tries at once, for example because the device just came back to the Wi-Fi or somebody pressed the button. */
  retry() { if (this.target && this.state.phase !== "READY") { this.tries = 0; this.connect(); } }

  private drop() {
    clearTimeout(this.timer);
    clearInterval(this.heart);
    const { socket } = this;
    this.socket = null;
    if (socket) { socket.onopen = socket.onmessage = socket.onclose = null; socket.onerror = () => {}; try { socket.close(); } catch { /* It was not open yet. */ } }
    for (const waiting of this.asked.values()) { clearTimeout(waiting.timer); waiting.fail(new HubError("LOST", "The connection to the Local Hub was lost.")); }
    this.asked.clear();
  }

  private connect() {
    this.drop();
    const { target } = this;
    if (!target?.addresses.length) return this.set({ phase: "UNREACHABLE", message: "The address of the Local Hub is not known yet." });
    const address = target.addresses[this.at % target.addresses.length];
    let socket: Socket;
    try { socket = this.env.open(`wss://${hostOf(address)}:${target.port}/ws`); } catch { return this.failed(); }
    this.socket = socket;
    this.timer = setTimeout(() => this.failed(), OPEN_MS);
    socket.onmessage = ({ data }) => { if (this.socket === socket) this.hear(JSON.parse(String(data)) as Push | Reply, address); };
    socket.onclose = () => { if (this.socket === socket) this.failed(); };
    socket.onerror = () => {};
  }

  /** Goes through all known addresses quickly, then waits longer after each round. */
  private failed() {
    const wasReady = this.state.phase === "READY";
    this.drop();
    if (!this.target) return;
    if (!wasReady) this.at++;
    const round = this.at % this.target.addresses.length === 0;
    if (round && !wasReady) this.tries++;
    const settled = ["UNPAIRED", "PENDING", "REVOKED", "OTHER_HUB", "OUTDATED"].includes(this.state.phase);
    if (this.tries > 0 || wasReady) this.set({ phase: settled ? this.state.phase : wasReady ? "CONNECTING" : "UNREACHABLE", self: wasReady ? this.state.self : null, responseMs: null });
    const wait = round || wasReady ? waits[Math.min(this.tries, waits.length - 1)] : 50;
    this.timer = setTimeout(() => this.connect(), wait + Math.random() * wait * 0.3);
  }

  private hear(message: Push | Reply, address: string) {
    if ("re" in message) {
      const waiting = this.asked.get(message.re);
      if (!waiting) return;
      this.asked.delete(message.re);
      clearTimeout(waiting.timer);
      if (message.ok) waiting.done(message.data);
      else waiting.fail(new HubError(message.error.code, message.error.message, message.error.details));
      return;
    }
    switch (message.push) {
      case "hello":
        clearTimeout(this.timer);
        if (message.hubId !== this.target?.hubId) { this.at++; this.set({ phase: "OTHER_HUB", message: "Another restaurant's Local Hub answered at this address." }); return this.later(); }
        if (message.protocol !== PROTOCOL) { this.set({ phase: "OUTDATED", message: "The app and the Local Hub have different versions. Update the older one." }); return this.later(); }
        this.nonce = message.nonce;
        if (message.addresses.length) this.env.moved?.(message.addresses);
        this.set({ address, hubName: message.name, hubVersion: message.version });
        void this.signIn();
        return;
      case "event": {
        const { board } = this.state;
        const next = board && applyEvent(board, message.event);
        if (next) this.set({ board: next });
        else if (board) void this.reload();
        this.env.event?.(message.event);
        return;
      }
      case "cloud": return this.set({ cloud: message.cloud });
      case "jobs": return this.env.jobs?.(message.jobs);
      case "bye":
        if (message.code === "REVOKED") { this.drop(); this.set({ phase: "REVOKED", board: null, self: null, message: message.message }); this.timer = setTimeout(() => this.connect(), 60_000); }
    }
  }
  private later() { this.drop(); this.timer = setTimeout(() => this.connect(), 15_000); }
  private async reload() { try { this.set({ board: await this.request("board", {}) }); } catch { /* The next connection brings the whole board. */ } }

  private async signIn() {
    const { key } = this.env;
    try {
      const signature = await key.sign(challenge(this.target!.hubId, this.nonce));
      const { self, cloud, board } = (await this.ask("auth", { deviceId: key.deviceId, signature, pass: this.env.pass(), appVersion: this.env.appVersion })) as { self: DeviceSelf; cloud: CloudLink; board: Board | null };
      this.tries = 0;
      this.set({ phase: board ? "READY" : "PENDING", self, cloud, board, message: board ? null : "A manager has to approve this device." });
      clearInterval(this.heart);
      this.heart = setInterval(() => void this.ping(), PING_MS);
      if (board) void this.ping();
    } catch (error) {
      if (!(error instanceof HubError) || isLost(error)) return;
      if (error.code === "UNKNOWN_DEVICE") this.set({ phase: "UNPAIRED", self: null, board: null, message: null });
      else if (error.code === "REVOKED") { this.set({ phase: "REVOKED", self: null, board: null, message: error.message }); this.later(); }
      else { this.set({ message: error.message }); this.later(); }
    }
  }

  private async ping() {
    const started = performance.now();
    const { socket } = this;
    try { await this.ask("ping", {}, 6000); this.set({ responseMs: Math.round((performance.now() - started) * 10) / 10 }); } catch { if (this.socket === socket && socket) this.failed(); }
  }

  /** Asks to join. With a code or as a manager that works at once; otherwise a manager has to approve it. */
  async pair(input: { name: string; type: DeviceType; code?: string }): Promise<HubDevice> {
    const { device } = (await this.ask("pair", { ...input, publicKey: this.env.key.publicKey, pass: this.env.pass(), appVersion: this.env.appVersion })) as { device: HubDevice };
    await this.signIn();
    return device;
  }
  /** Somebody else signed in, or a fresh pass arrived. */
  async refreshPass() { if (this.socket && (this.state.phase === "READY" || this.state.phase === "PENDING")) await this.signIn(); }

  request<T extends RequestType>(type: T, data: RequestData<T>): Promise<Replies[T]> {
    return this.state.phase === "READY" ? (this.ask(type, data) as Promise<Replies[T]>) : Promise.reject(new HubError("UNREACHABLE", "The Local Hub cannot be reached."));
  }
  private ask(type: string, data: unknown, limit = ANSWER_MS): Promise<unknown> {
    const { socket } = this;
    if (!socket) return Promise.reject(new HubError("UNREACHABLE", "The Local Hub cannot be reached."));
    const id = String(++this.counter);
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.asked.delete(id); fail(new HubError("LOST", "The Local Hub did not answer in time.")); }, limit);
      this.asked.set(id, { done, fail, timer });
      try { socket.send(JSON.stringify({ id, type, data })); } catch { clearTimeout(timer); this.asked.delete(id); fail(new HubError("UNREACHABLE", "The Local Hub cannot be reached.")); }
    });
  }
}
