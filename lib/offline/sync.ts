import type { OfflineDecision, SyncReply } from "@/lib/validations/offline";
import { connectionLost, connectionNow, isReachable, watchConnection } from "./connection";
import { runQueue, type Answer, type Pause } from "./engine";
import { nudgeHub } from "@/lib/local-hub/browser";
import { isHubAway } from "@/lib/local-hub/sales";
import { clearOld, onQueueChange, readSales, updateSale } from "./queue";
import { afterReply, discardBody, mayHandle, syncBody, type LocalSale, type Scope } from "./records";

const TIMEOUT_MS = 25_000;
const LOCK = "tableos-offline-sync";

export interface SyncState { running: boolean; pause: Pause; lastSyncAt: number | null }
let state: SyncState = { running: false, pause: null, lastSyncAt: null };
const watchers = new Set<() => void>();
const set = (change: Partial<SyncState>) => { state = { ...state, ...change }; watchers.forEach((watch) => watch()); };
export const syncNow = () => state;
export const watchSync = (watch: () => void) => { watchers.add(watch); return () => void watchers.delete(watch); };

export async function post(body: object): Promise<Answer> {
  try {
    const response = await fetch("/api/pos/offline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.status) return { kind: "reply", reply: data as SyncReply };
    if (response.ok) return { kind: "lost" };
    return { kind: "refused", status: response.status, code: data?.error?.code ?? `HTTP_${response.status}`, message: data?.error?.message ?? "The server refused this sale." };
  } catch {
    return { kind: "lost" };
  }
}

async function decideThroughHub(id: string, decision: object): Promise<Answer> {
  try {
    const response = await fetch("/api/local-network", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "decide", id, decision }), signal: AbortSignal.timeout(TIMEOUT_MS) });
    const data = await response.json().catch(() => null);
    nudgeHub();
    return response.ok && data?.status ? { kind: "reply", reply: data as SyncReply } : { kind: "refused", status: response.status, code: data?.error?.code ?? "FAILED", message: data?.error?.message ?? "The server refused this." };
  } catch {
    return { kind: "lost" };
  }
}

/** One tab at a time works through the queue. A browser without locks relies on the server, which accepts each sale once. */
async function alone(work: () => Promise<void>, wait: boolean) {
  if (!navigator.locks) return work();
  await navigator.locks.request(LOCK, { ifAvailable: !wait }, async (lock) => { if (lock) await work(); });
}

let timer: ReturnType<typeof setTimeout> | undefined;

export async function syncQueue(scope: Scope, options: { force?: boolean; only?: string } = {}) {
  clearTimeout(timer);
  await alone(async () => {
    set({ running: true });
    try {
      const result = await runQueue(scope, { read: readSales, update: updateSale, send: post }, { ...options, hubAway: isHubAway() });
      if (result.sent || options.force) nudgeHub();
      set({ pause: result.pause, ...(result.sent ? { lastSyncAt: Date.now() } : {}) });
      if (!result.reachable) connectionLost();
      if (result.nextTryAt !== null && !result.pause) timer = setTimeout(() => void syncQueue(scope).catch(() => {}), Math.max(500, result.nextTryAt - Date.now()));
    } finally {
      set({ running: false });
    }
  }, Boolean(options.force));
}

/** A supervisor's answer to a sale that could not be recorded by itself. Nothing changes here until the server agrees. */
export async function decideSale(sale: LocalSale, choice: { decision: OfflineDecision } | { discard: string }): Promise<Answer> {
  const { sales } = await readSales();
  const parent = sales.find((s) => s.id === sale.dependsOn);
  // The order was made on another device and reached the cloud through the Hub, which is the only one that knows it.
  const answer = sale.hub && sale.dependsOn && !parent ? await decideThroughHub(sale.id, "discard" in choice ? { discard: choice.discard } : { sale: choice.decision }) : await post("discard" in choice ? discardBody(sale, choice.discard, new Date()) : syncBody(sale, parent?.orderIds ?? sale.sale.orderIds, new Date(), choice.decision));
  if (answer.kind === "reply") await updateSale(sale.id, (s) => afterReply(s, answer.reply, new Date()));
  return answer;
}

/** Sends waiting sales whenever there is a chance: now, after a sale, when the connection returns, and when the app comes back to the front. */
export function startSync(scope: Scope) {
  let reachable = isReachable(connectionNow().reach);
  const run = (options?: { force?: boolean }) => void syncQueue(scope, options).catch(() => {});
  const waiting = async () => (await readSales().catch(() => ({ sales: [] as LocalSale[] }))).sales.filter((s) => mayHandle(s, scope) && s.userId === scope.userId && (s.status === "PENDING" || s.status === "FAILED"));
  const retry = async () => { if (isReachable(connectionNow().reach) && (await waiting()).length) run({ force: true }); };
  const stops = [
    watchConnection(() => {
      const now = isReachable(connectionNow().reach) && connectionNow().reach !== "CHECKING";
      if (now && !reachable) void retry();
      reachable = now;
    }),
    onQueueChange(async () => { if (!state.running && isReachable(connectionNow().reach) && (await waiting()).some((s) => s.status === "PENDING" && s.nextTryAt <= Date.now())) run(); }),
  ];
  // The Hub may stay away after it accepted sales. Then this device has to bring them online itself.
  const lookAgain = setInterval(async () => { if (isReachable(connectionNow().reach) && isHubAway() && (await waiting()).some((s) => s.hub && s.status === "PENDING")) run(); }, 60_000);
  const onFront = () => { if (document.visibilityState === "visible") void retry(); };
  document.addEventListener("visibilitychange", onFront);
  void clearOld().catch(() => 0);
  void retry();
  return () => {
    clearTimeout(timer);
    clearInterval(lookAgain);
    document.removeEventListener("visibilitychange", onFront);
    stops.forEach((stop) => stop());
  };
}
