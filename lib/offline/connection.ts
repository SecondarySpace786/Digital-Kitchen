import type { ConnectionStatus } from "@/lib/realtime/connection";

/** SERVER_DOWN: the network works, TableOS does not answer. */
export type Reach = "CHECKING" | "ONLINE" | "SLOW" | "OFFLINE" | "SERVER_DOWN";
export interface ConnectionState { reach: Reach; lastOkAt: number | null }

const TIMEOUT_MS = 6000;
export const SLOW_MS = 2500;
const RETRY_MS = [3000, 6000, 12_000, 30_000];

let state: ConnectionState = { reach: "CHECKING", lastOkAt: null };
const watchers = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
let checking: Promise<void> | null = null;

function set(reach: Reach) {
  const ok = reach === "ONLINE" || reach === "SLOW";
  if (ok) failures = 0;
  if (state.reach === reach && !ok) return;
  const changed = state.reach !== reach;
  state = { reach, lastOkAt: ok ? Date.now() : state.lastOkAt };
  if (changed) watchers.forEach((watch) => watch());
}

export const isReachable = (reach: Reach) => reach !== "OFFLINE" && reach !== "SERVER_DOWN";
export const connectionNow = () => state;
const first: ConnectionState = { reach: "CHECKING", lastOkAt: null };
export const connectionAtStart = () => first;

/** Asks the server itself. That the device has a network says nothing about the server. */
export function checkConnection() {
  checking ??= (async () => {
    clearTimeout(timer);
    const started = performance.now();
    try {
      if (!navigator.onLine) throw new TypeError("offline");
      const response = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      set(!response.ok ? "SERVER_DOWN" : performance.now() - started > SLOW_MS ? "SLOW" : "ONLINE");
    } catch {
      set(navigator.onLine ? "SERVER_DOWN" : "OFFLINE");
    }
    // Checks go on only while something is wrong. A working screen has its live updates to tell it.
    if (!isReachable(state.reach)) timer = setTimeout(() => void checkConnection(), RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]);
  })().finally(() => { checking = null; });
  return checking;
}

/** Any request that got no answer is a reason to look closer. */
export const connectionLost = () => void checkConnection();

/** Live updates prove that the server is there, so no extra request is needed while they run. */
export function followLiveUpdates(status: ConnectionStatus) {
  if (status === "connected") { clearTimeout(timer); set("ONLINE"); }
  else if (status === "offline") void checkConnection();
  else if (status === "reconnecting" || status === "disconnected") void checkConnection();
}

export function watchConnection(watch: () => void) {
  if (!watchers.size) {
    window.addEventListener("online", connectionLost);
    window.addEventListener("offline", connectionLost);
  }
  watchers.add(watch);
  return () => {
    watchers.delete(watch);
    if (watchers.size) return;
    window.removeEventListener("online", connectionLost);
    window.removeEventListener("offline", connectionLost);
    clearTimeout(timer);
  };
}
