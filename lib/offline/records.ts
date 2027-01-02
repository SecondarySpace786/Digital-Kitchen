import type { SlipData } from "@/lib/pos/receipt";
import type { OfflineAction, OfflineSaleInput, SyncReply } from "@/lib/validations/offline";
import type { SubmitInput } from "@/lib/validations/pos";

export type SaleStatus = "PENDING" | "FAILED" | "REVIEW" | "SYNCED" | "DISCARDED";

/** A sale that was taken on this device and may not have reached the server yet. */
export interface LocalSale {
  version: 1;
  /** Also the request id, so the server can never record the sale twice. */
  id: string;
  restaurantId: string;
  userId: string;
  userName: string;
  deviceId: string;
  localReference: string;
  takenAt: string;
  status: SaleStatus;
  attempts: number;
  nextTryAt: number;
  problem: { code: string; message: string; facts?: unknown } | null;
  /** Pays for another sale on this device, which has to arrive first. */
  dependsOn: string | null;
  sale: Pick<SubmitInput, "draft" | "orderIds" | "handOver" | "tip" | "tenders" | "cashReceived" | "holdId">;
  sold: OfflineSaleInput["sold"];
  withOffers: boolean;
  total: number;
  cash: number;
  /** For printing. Emptied of the guest's details once the server has the sale. */
  slip: SlipData;
  orderIds: string[];
  orderNumber: string | null;
  syncedAt: string | null;
  /** Set once the sale was offered to the restaurant's Local Hub, which then brings it online. */
  hub?: { hubId: string; state: "ASKING" | "ACCEPTED"; until: number; acceptedAt: string | null };
}

export interface Scope { restaurantId: string; userId: string; supervisor: boolean }

export const MAX_ATTEMPTS = 8;
const LONGEST_WAIT_MS = 5 * 60_000;
export const KEEP_FINISHED_DAYS = 7;
/** An old menu may have wrong prices, so the till warns, and later refuses. */
export const OLD_MENU_HOURS = 24;
export const EXPIRED_MENU_HOURS = 72;

export const isFinished = (sale: Pick<LocalSale, "status">) => sale.status === "SYNCED" || sale.status === "DISCARDED";
export const isWaiting = (sale: LocalSale) => !isFinished(sale);

/** A row this version cannot read is kept and counted, never deleted or sent. */
export const isReadable = (row: unknown): row is LocalSale => {
  const sale = row as Partial<LocalSale> | null;
  return !!sale && sale.version === 1 && [sale.id, sale.restaurantId, sale.userId, sale.takenAt, sale.localReference, sale.status].every((v) => typeof v === "string" && v) && !!sale.sale && !!sale.sold && typeof sale.total === "number";
};

export const mayHandle = (sale: LocalSale, scope: Scope) => sale.restaurantId === scope.restaurantId && (sale.userId === scope.userId || scope.supervisor);

/** Waits longer after each failure, and not every device at the same moment. */
export const waitAfter = (attempts: number, random = Math.random) => Math.round(Math.min(2000 * 2 ** (attempts - 1), LONGEST_WAIT_MS) * (0.8 + random() * 0.4));

/** The Hub has it, or is being asked, so this device does not send it as well. Two senders would do no harm, but could arrive in the wrong order. */
export const isWithHub = (sale: Pick<LocalSale, "hub">, now: number, hubAway = false) => !!sale.hub && (sale.hub.state === "ACCEPTED" ? !hubAway : sale.hub.until > now);

const identity = (sale: LocalSale, now: Date) => ({
  id: sale.id, restaurantId: sale.restaurantId, takenById: sale.userId, takenByName: sale.userName, localReference: sale.localReference, deviceId: sale.deviceId, takenAt: sale.takenAt, sentAt: now.toISOString(), total: sale.total,
});

export const syncBody = (sale: LocalSale, orderIds: string[], now: Date, decision?: Extract<OfflineAction, { action: "sync" }>["decision"]): Extract<OfflineAction, { action: "sync" }> => ({
  action: "sync", decision, operation: { ...identity(sale, now), withOffers: sale.withOffers, sold: sale.sold, sale: { ...sale.sale, action: "submit", requestId: sale.id, orderIds } },
});

export const discardBody = (sale: LocalSale, reason: string, now: Date): Extract<OfflineAction, { action: "discard" }> => ({ action: "discard", reason, operation: { ...identity(sale, now), cash: sale.cash } });

/** The record after the server answered. Personal details go as soon as the server has them. */
export function afterReply(sale: LocalSale, reply: SyncReply, now: Date): LocalSale {
  if (reply.status === "REVIEW") return { ...sale, status: "REVIEW", problem: { code: reply.problem, message: reply.message, facts: reply.facts } };
  const finished = { ...sale, sale: { ...sale.sale, draft: null }, sold: { ...sale.sold, lines: [] }, slip: { ...sale.slip, customer: null, items: [] }, attempts: 0 };
  return reply.status === "SYNCED"
    ? { ...finished, status: "SYNCED", problem: null, orderIds: reply.orderIds, orderNumber: reply.orderNumber, syncedAt: reply.syncedAt }
    : { ...finished, status: "DISCARDED", problem: { code: "DISCARDED", message: reply.reason ?? "Removed by a supervisor." }, syncedAt: now.toISOString() };
}

export function afterFailure(sale: LocalSale, problem: NonNullable<LocalSale["problem"]>, now: Date, random?: () => number): LocalSale {
  const attempts = sale.attempts + 1;
  return { ...sale, attempts, problem, status: attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING", nextTryAt: now.getTime() + waitAfter(attempts, random) };
}

export const needsReview = (sale: LocalSale, code: string, message: string, facts?: unknown): LocalSale => ({ ...sale, status: "REVIEW", problem: { code, message, facts } });
