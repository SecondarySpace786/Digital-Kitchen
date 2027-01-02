import { connectionNow, isReachable } from "@/lib/offline/connection";
import { readSales, updateSale, withdrawSale } from "@/lib/offline/queue";
import { afterReply, isWaiting, needsReview, type LocalSale } from "@/lib/offline/records";
import { generateLocalOrderNumber } from "@/lib/order-number";
import { askHub, catchUpSteps, hubNow, onHubEvent, watchHub } from "./browser";
import { HubError, isLost } from "./client";
import type { SaleState } from "./protocol";

/** Brings the sales of this device and the Local Hub together. A sale is always saved on the device first. */

const ANSWER_WITHIN_MS = 60_000;
export const offeredTo = (sale: LocalSale, hubId: string): LocalSale => ({ ...sale, hub: { hubId, state: "ASKING", until: Date.now() + ANSWER_WITHIN_MS, acceptedAt: null } });

/** The sale after the Hub said how it stands. */
export function afterHub(sale: LocalSale, state: SaleState): LocalSale {
  const accepted: LocalSale = { ...sale, hub: { hubId: sale.hub?.hubId ?? "", state: "ACCEPTED", until: 0, acceptedAt: state.acceptedAt } };
  if (state.status === "SYNCED") return afterReply(accepted, { status: "SYNCED", orderIds: state.orderIds, orderNumber: state.orderNumber, syncedAt: state.syncedAt! }, new Date());
  if (state.status === "DISCARDED") return afterReply(accepted, { status: "DISCARDED", by: null, reason: state.problem?.message ?? null }, new Date());
  return state.status === "REVIEW" ? needsReview(accepted, state.problem!.code, state.problem!.message) : { ...accepted, status: "PENDING", problem: null, attempts: 0, nextTryAt: 0 };
}

const withNewNumber = (sale: LocalSale): LocalSale => {
  const localReference = generateLocalOrderNumber();
  return { ...sale, localReference, slip: { ...sale.slip, provisional: localReference, orderNumber: sale.slip.orderNumber === sale.localReference ? localReference : sale.slip.orderNumber } };
};

export type Offer = { kind: "accepted"; sale: LocalSale; warnings: string[] } | { kind: "unanswered"; sale: LocalSale } | { kind: "refused"; code: string; message: string };

/** Hands over one sale. `sameParty` is asked when somebody else just took the table. */
export async function offerSale(sale: LocalSale, tableVersion: number | undefined, sameParty: (message: string) => boolean): Promise<Offer> {
  let current = sale;
  let agreed = false;
  for (let tries = 0; ; tries++) {
    try {
      const state = await askHub("sell", { sale: current, sentAt: new Date().toISOString(), tableVersion, sameParty: agreed });
      const saved = await updateSale(sale.id, (s) => afterHub(s, state));
      return { kind: "accepted", sale: saved ?? current, warnings: state.warnings };
    } catch (error) {
      if (isLost(error) || !(error instanceof HubError)) return { kind: "unanswered", sale: current };
      if (error.code === "REFERENCE_TAKEN" && tries < 5) { current = (await updateSale(sale.id, withNewNumber)) ?? current; continue; }
      if (error.code === "TABLE_TAKEN" && !agreed && sameParty(error.message)) { agreed = true; continue; }
      await withdrawSale(sale.id);
      return { kind: "refused", code: error.code, message: error.message };
    }
  }
}

/**
 * What to do with a waiting sale that the Hub does not know, for example because it was restored from a backup or replaced.
 * OFFER it again, or RELEASE it, so that this device brings it online itself. Otherwise it would wait for a Hub that never sends it.
 */
export function unknownToHub(sale: LocalSale, { isCloudThere, isOwn, isParentHere }: { isCloudThere: boolean; isOwn: boolean; isParentHere: boolean }): "OFFER" | "RELEASE" {
  if (sale.status === "REVIEW" || !isOwn) return "RELEASE";
  // Cash for an order of another device: only the Hub can tell the cloud which order is meant.
  return !isCloudThere || (sale.dependsOn !== null && !isParentHere) ? "OFFER" : "RELEASE";
}
const withoutHub = ({ hub, ...sale }: LocalSale): LocalSale => { void hub; return sale; };
const ASK_AT_ONCE = 500;

let catching = false;
/** After each connection: what became of our sales, and those the Hub never got. */
async function catchUp() {
  const { known, link } = hubNow();
  if (catching || link.phase !== "READY" || !known) return;
  catching = true;
  try {
    const { sales } = await readSales();
    const waiting = sales.filter((s) => isWaiting(s) && s.restaurantId === known.restaurantId).slice(0, ASK_AT_ONCE);
    if (!waiting.length) return;
    const states = new Map((await askHub("sale.status", { ids: waiting.map((s) => s.id) })).map((s) => [s.id, s]));
    for (const sale of waiting) {
      const state = states.get(sale.id);
      if (state) { await updateSale(sale.id, (s) => afterHub(s, state)); continue; }
      // A tab may be offering it at this very moment.
      if (sale.hub?.state === "ASKING" && sale.hub.until > Date.now()) continue;
      const next = unknownToHub(sale, { isCloudThere: isReachable(connectionNow().reach), isOwn: link.self?.person?.id === sale.userId, isParentHere: sales.some((s) => s.id === sale.dependsOn) });
      if (next === "RELEASE") { if (sale.hub) await updateSale(sale.id, withoutHub); continue; }
      try {
        const accepted = await askHub("sell", { sale, sentAt: new Date().toISOString(), sameParty: true });
        await updateSale(sale.id, (s) => afterHub(s, accepted));
      } catch (error) {
        if (isLost(error)) return;
        // The order may still be on its way to this Hub. Anything else waits here for the cloud.
        if (!(error instanceof HubError && error.code === "ORDER_NOT_FOUND" && sale.dependsOn)) await updateSale(sale.id, withoutHub);
      }
    }
  } catch { /* Tried again after the next connection. */ } finally {
    catching = false;
  }
}

const LOOK_AGAIN_MS = 60_000;
/** Follows the Hub for as long as a page is open. */
export function followSales() {
  let wasReady = false;
  const look = () => { const isReady = hubNow().link.phase === "READY"; if (isReady && !wasReady) void catchUp().then(catchUpSteps); wasReady = isReady; };
  look();
  // What the cloud has by now may be forgotten here, and an order that was missing may have arrived.
  const again = setInterval(() => void catchUp().then(catchUpSteps), LOOK_AGAIN_MS);
  const stops = [watchHub(look), onHubEvent(({ sale }) => {
    if (!sale) return;
    const now = new Date();
    void updateSale(sale.id, (s) => sale.status === "SYNCED" ? afterReply(s, sale, now) : sale.status === "DISCARDED" ? afterReply(s, { status: "DISCARDED", by: null, reason: sale.message }, now) : needsReview(s, sale.code, sale.message)).catch(() => {});
  })];
  return () => { clearInterval(again); stops.forEach((stop) => stop()); };
}

const GONE_AFTER_MS = 3 * 60_000;
/** The cloud answers but the Hub has not for minutes, so this device stops counting on it. */
export const isHubAway = (now = Date.now()) => { const { link, known } = hubNow(); return !known?.paired || (link.phase !== "READY" && now - Math.max(link.since, hubNow().readyAt ?? 0) > GONE_AFTER_MS); };
