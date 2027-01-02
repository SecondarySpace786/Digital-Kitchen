import { connectionNow, isReachable } from "@/lib/offline/connection";
import { readSales, updateSale, withdrawSale } from "@/lib/offline/queue";
import { afterReply, isWaiting, needsReview, type LocalSale } from "@/lib/offline/records";
import { generateLocalOrderNumber } from "@/lib/order-number";
import { askHub, hubNow, onHubEvent, watchHub } from "./browser";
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

let catching = false;
/** After each connection: what became of our sales, and those the Hub never got. */
async function catchUp() {
  const { known, link } = hubNow();
  if (catching || link.phase !== "READY" || !known) return;
  catching = true;
  try {
    const waiting = (await readSales()).sales.filter((s) => isWaiting(s) && s.restaurantId === known.restaurantId);
    if (!waiting.length) return;
    const states = new Map((await askHub("sale.status", { ids: waiting.map((s) => s.id).slice(0, 500) })).map((s) => [s.id, s]));
    for (const sale of waiting) {
      const state = states.get(sale.id);
      if (state) { await updateSale(sale.id, (s) => afterHub(s, state)); continue; }
      // While the cloud answers, it gets the sale directly. A sale that waits for a decision is not the Hub's business.
      if (isReachable(connectionNow().reach) || sale.status === "REVIEW" || link.self?.person?.id !== sale.userId) continue;
      try {
        const accepted = await askHub("sell", { sale, sentAt: new Date().toISOString(), sameParty: true });
        await updateSale(sale.id, (s) => afterHub(s, accepted));
      } catch (error) {
        if (isLost(error)) return;
        // The Hub cannot take it, so it waits here for the cloud.
        await updateSale(sale.id, ({ hub, ...s }) => { void hub; return s; });
      }
    }
  } catch { /* Tried again after the next connection. */ } finally {
    catching = false;
  }
}

/** Follows the Hub for as long as a page is open. */
export function followSales() {
  let wasReady = false;
  const look = () => { const isReady = hubNow().link.phase === "READY"; if (isReady && !wasReady) void catchUp(); wasReady = isReady; };
  look();
  const stops = [watchHub(look), onHubEvent(({ sale }) => {
    if (!sale) return;
    const now = new Date();
    void updateSale(sale.id, (s) => sale.status === "SYNCED" ? afterReply(s, sale, now) : sale.status === "DISCARDED" ? afterReply(s, { status: "DISCARDED", by: null, reason: sale.message }, now) : needsReview(s, sale.code, sale.message)).catch(() => {});
  })];
  return () => stops.forEach((stop) => stop());
}

const GONE_AFTER_MS = 3 * 60_000;
/** The cloud answers but the Hub has not for minutes, so this device stops counting on it. */
export const isHubAway = (now = Date.now()) => { const { link, known } = hubNow(); return !known?.paired || (link.phase !== "READY" && now - Math.max(link.since, hubNow().readyAt ?? 0) > GONE_AFTER_MS); };
