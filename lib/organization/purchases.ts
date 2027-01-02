import { round } from "@/lib/inventory/units";

export const REQUEST_STATUSES = {
  PENDING: { label: "Waiting for approval", tone: "wait" },
  APPROVED: { label: "Approved", tone: "info" },
  ORDERED: { label: "Ordered", tone: "info" },
  FULFILLED: { label: "On its way or delivered", tone: "good" },
  REJECTED: { label: "Rejected", tone: "bad" },
  CANCELLED: { label: "Cancelled", tone: "plain" },
} as const;
export type RequestStatus = keyof typeof REQUEST_STATUSES;

export interface Wanted { requestId: string; itemId: string; branchId: string; ingredientId: string; quantity: number }

/** Adds up what several branches ask for. Every kilogram stays traceable to the request it belongs to. */
export const combine = (wanted: readonly Wanted[]) =>
  [...Map.groupBy(wanted, (w) => w.ingredientId)].map(([ingredientId, parts]) => ({ ingredientId, quantity: round(parts.reduce((sum, p) => sum + p.quantity, 0)), parts }));

/** What is still free of a delivery for a request, after the shares already handed on. */
export const shareLeft = (received: number, handedOn: readonly number[]) => Math.max(0, round(received - handedOn.reduce((sum, q) => sum + q, 0)));
