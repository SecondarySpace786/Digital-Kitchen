import type { OrderStatus } from "@prisma/client";

export const CLOSED_ORDER_STATUSES: OrderStatus[] = ["COMPLETED", "CANCELLED"];

/** Money is compared in cents to avoid floating point drift. */
const cents = (value: number) => Math.round(value * 100);

export const balanceDue = (total: number, paid: number) => Math.max(0, cents(total) - cents(paid)) / 100;

const ORDER_STAGE: Record<OrderStatus, number> = {
  PENDING_APPROVAL: 0,
  APPROVED: 1,
  PREPARING: 2,
  READY: 3,
  SERVED: 4,
  COMPLETED: 5,
  CANCELLED: 5,
};

const FINISHED_DELIVERY = ["DELIVERED", "CANCELLED", "FAILED"];

/** A finished delivery cannot be reopened by a stale screen. */
export const canMoveDelivery = (from: string, to: string) => from === to || !FINISHED_DELIVERY.includes(from);

/** Orders only move forward, or get cancelled; finished orders stay finished. */
export function canMoveOrder(from: OrderStatus, to: OrderStatus): boolean {
  if (CLOSED_ORDER_STATUSES.includes(from)) return false;
  return ORDER_STAGE[to] > ORDER_STAGE[from];
}

/** A paid order stays in the kitchen until it has been served. */
export function statusAfterPayment(status: OrderStatus, total: number, paid: number): OrderStatus {
  return status === "SERVED" && balanceDue(total, paid) === 0 ? "COMPLETED" : status;
}

/** A visit ends once nothing is left open and at least one order was settled. */
export function isVisitFinished(statuses: OrderStatus[]): boolean {
  return (
    statuses.some((status) => status === "COMPLETED") &&
    statuses.every((status) => CLOSED_ORDER_STATUSES.includes(status))
  );
}

export type VisitStage = "ACTIVE" | "BILL_REQUESTED" | "PARTIALLY_PAID" | "PAID";

export function visitStage(total: number, paid: number, billRequested: boolean): VisitStage {
  if (total > 0 && balanceDue(total, paid) === 0) return "PAID";
  if (paid > 0) return "PARTIALLY_PAID";
  return billRequested ? "BILL_REQUESTED" : "ACTIVE";
}
