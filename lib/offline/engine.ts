import type { SyncReply } from "@/lib/validations/offline";
import { afterFailure, afterReply, isWithHub, mayHandle, needsReview, syncBody, type LocalSale, type Scope } from "./records";

/** What the device heard back. `lost` also covers a reply that never arrived after the server saved the sale. */
export type Answer = { kind: "reply"; reply: SyncReply } | { kind: "refused"; status: number; code: string; message: string } | { kind: "lost" };
export type Pause = "SIGNED_OUT" | "OTHER_ACCOUNT" | "OTHER_BRANCH" | null;
export type RunResult = { sent: number; pause: Pause; reachable: boolean; nextTryAt: number | null };

interface Ports {
  read: () => Promise<{ sales: LocalSale[] }>;
  update: (id: string, next: (sale: LocalSale) => LocalSale) => Promise<LocalSale | null>;
  send: (body: object) => Promise<Answer>;
  now?: () => Date;
}

/** The sales are fine, but whoever is signed in now cannot send them. They wait for the right person. */
const WRONG_SEAT = new Map<string, Pause>([["OTHER_PERSON", "OTHER_ACCOUNT"], ["PREVIEW_READ_ONLY", "OTHER_ACCOUNT"], ["OTHER_RESTAURANT", "OTHER_BRANCH"], ["BRANCH_CLOSED_TO_YOU", "OTHER_BRANCH"]]);
/** The gateway answers with these when the server itself cannot, so nothing else would get through either. */
const SERVER_AWAY = new Set([502, 503, 504]);

const order = (sales: LocalSale[]) => [...sales].sort((a, b) => a.takenAt.localeCompare(b.takenAt));

/**
 * Sends every sale that is due, oldest first, one at a time. A sale that fails does not hold up the
 * others, except those that pay for it. `force` also takes sales that are waiting or gave up.
 */
export async function runQueue(scope: Scope, { read, update, send, now = () => new Date() }: Ports, { force = false, only, hubAway = false }: { force?: boolean; only?: string; /** The Local Hub has been gone for a while, so this device sends what the Hub accepted. */ hubAway?: boolean } = {}): Promise<RunResult> {
  const result: RunResult = { sent: 0, pause: null, reachable: true, nextTryAt: null };
  const all = new Map((await read()).sales.map((s) => [s.id, s]));
  const isDue = (s: LocalSale) => s.id !== only && isWithHub(s, now().getTime(), hubAway) ? false : s.status === "PENDING" ? force || s.nextTryAt <= now().getTime() : force && (s.status === "FAILED" || (s.status === "REVIEW" && s.id === only));
  const mine = order([...all.values()].filter((s) => mayHandle(s, scope) && (only ? s.id === only : s.userId === scope.userId)));

  for (const waiting of mine) {
    if (!isDue(waiting)) continue;
    const sale = waiting;
    const store = async (next: (s: LocalSale) => LocalSale) => { const saved = await update(sale.id, next); if (saved) all.set(sale.id, saved); };
    const parent = sale.dependsOn ? all.get(sale.dependsOn) : null;
    if (sale.dependsOn && parent?.status !== "SYNCED") {
      // Made on another device: only the Hub knows that order.
      if (!parent && sale.hub) continue;
      if (!parent || parent.status === "DISCARDED") await store((s) => needsReview(s, "ORDER_REMOVED", "The order this cash was paid for is no longer there."));
      continue;
    }
    const answer = await send(syncBody(sale, parent?.orderIds ?? sale.sale.orderIds, now()));
    if (answer.kind === "reply") {
      await store((s) => afterReply(s, answer.reply, now()));
      if (answer.reply.status === "SYNCED") result.sent += 1;
    } else if (answer.kind === "refused" && answer.status === 401) {
      return { ...result, pause: "SIGNED_OUT" };
    } else if (answer.kind === "refused" && WRONG_SEAT.has(answer.code)) {
      return { ...result, pause: WRONG_SEAT.get(answer.code)! };
    } else if (answer.kind === "refused" && answer.status < 500 && answer.status !== 429 && answer.status !== 408) {
      await store((s) => needsReview(s, answer.code, answer.message));
    } else {
      const problem = answer.kind === "lost" ? { code: "NO_ANSWER", message: "The server did not answer." } : { code: answer.code, message: answer.message };
      await store((s) => afterFailure(s, problem, now()));
      if (answer.kind === "lost" || SERVER_AWAY.has(answer.status)) { result.reachable = false; break; }
    }
  }
  const later = [...all.values()].filter((s) => s.status === "PENDING" && s.userId === scope.userId && s.restaurantId === scope.restaurantId && !s.dependsOn && (hubAway || s.hub?.state !== "ACCEPTED")).map((s) => Math.max(s.nextTryAt, s.hub?.state === "ASKING" ? s.hub.until : 0));
  result.nextTryAt = later.length ? Math.min(...later) : null;
  return result;
}
