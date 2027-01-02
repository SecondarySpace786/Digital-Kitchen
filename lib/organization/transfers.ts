import { round } from "@/lib/inventory/units";
import { roundMoney } from "@/lib/finance/money";
import type { OrgPermission } from "./roles";

export const TRANSFER_STATUSES = {
  REQUESTED: { label: "Waiting for approval", tone: "amber" },
  APPROVED: { label: "Approved", tone: "blue" },
  PICKING: { label: "Being packed", tone: "blue" },
  DISPATCHED: { label: "Sent", tone: "violet" },
  IN_TRANSIT: { label: "On the way", tone: "violet" },
  PARTIALLY_RECEIVED: { label: "Partly received", tone: "amber" },
  RECEIVED: { label: "Received", tone: "green" },
  DISPUTED: { label: "Difference to settle", tone: "red" },
  RECONCILED: { label: "Difference settled", tone: "green" },
  COMPLETED: { label: "Completed", tone: "green" },
  RETURNED: { label: "Returned", tone: "zinc" },
  REJECTED: { label: "Rejected", tone: "red" },
  CANCELLED: { label: "Cancelled", tone: "zinc" },
} as const;
export type TransferStatus = keyof typeof TRANSFER_STATUSES;

/** Nothing more happens to these. */
export const FINISHED: TransferStatus[] = ["COMPLETED", "RETURNED", "REJECTED", "CANCELLED"];
/** The goods have left one branch and are not fully settled yet. */
export const ON_THE_ROAD: TransferStatus[] = ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED", "DISPUTED"];

type Side = "from" | "to" | "either";
interface Step { label: string; from: TransferStatus[]; needs: OrgPermission; side: Side }

/** Every step, the states it starts from, and who at which branch may take it. */
export const TRANSFER_STEPS = {
  approve: { label: "Approve", from: ["REQUESTED"], needs: "transfers.approve", side: "from" },
  reject: { label: "Reject", from: ["REQUESTED"], needs: "transfers.approve", side: "from" },
  cancel: { label: "Cancel", from: ["REQUESTED", "APPROVED", "PICKING"], needs: "transfers.request", side: "either" },
  pick: { label: "Start packing", from: ["APPROVED"], needs: "transfers.dispatch", side: "from" },
  dispatch: { label: "Send the goods", from: ["APPROVED", "PICKING"], needs: "transfers.dispatch", side: "from" },
  depart: { label: "Left the building", from: ["DISPATCHED"], needs: "transfers.dispatch", side: "from" },
  receive: { label: "Receive", from: ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"], needs: "transfers.receive", side: "to" },
  takeBack: { label: "Take back what did not arrive", from: ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"], needs: "transfers.receive", side: "from" },
  settle: { label: "Settle the difference", from: ["DISPUTED"], needs: "transfers.approve", side: "either" },
  complete: { label: "Complete", from: ["RECEIVED", "RECONCILED"], needs: "transfers.receive", side: "either" },
} as const satisfies Record<string, Step>;
export type TransferStep = keyof typeof TRANSFER_STEPS;
/** What a recorded step is called in the history and on paper. */
export const stepLabel = (action: string) => (action === "request" ? "Asked for" : ((TRANSFER_STEPS as Record<string, Step>)[action]?.label ?? action));

export function mayStep(step: TransferStep, status: string, at: { from: readonly OrgPermission[]; to: readonly OrgPermission[] }) {
  const rule: Step = TRANSFER_STEPS[step];
  if (!rule.from.includes(status as TransferStatus)) return false;
  return (rule.side !== "to" && at.from.includes(rule.needs)) || (rule.side !== "from" && at.to.includes(rule.needs));
}

export const stepsFor = (status: string, at: { from: readonly OrgPermission[]; to: readonly OrgPermission[] }) =>
  (Object.keys(TRANSFER_STEPS) as TransferStep[]).filter((step) => mayStep(step, status, at));

export interface TransferLine { dispatched: number; received: number; damaged: number; missing: number; returned: number; unitCost: number }

const accounted = (l: TransferLine) => round(l.received + l.damaged + l.missing + l.returned);
/** Sent, and nobody has said yet what became of it. */
export const onTheWay = (l: TransferLine) => round(l.dispatched - accounted(l));

export function statusAfterReceipt(lines: TransferLine[]): TransferStatus {
  if (lines.some((l) => onTheWay(l) > 0)) return "PARTIALLY_RECEIVED";
  if (lines.some((l) => l.damaged > 0 || l.missing > 0)) return "DISPUTED";
  return lines.every((l) => l.received === 0) ? "RETURNED" : "RECEIVED";
}

/** The value of a part of a line, rounded so that all parts together are worth exactly what was sent. */
export function valueOfPart(unitCost: number, before: number, quantity: number) {
  return roundMoney(roundMoney((before + quantity) * unitCost) - roundMoney(before * unitCost));
}

export interface Lot { batchNumber: string | null; expiresAt: string | null; manufacturedAt: string | null; quantity: number }

/** The lots behind a part of what was sent, after the part that is already accounted for. */
export function lotsBetween(lots: Lot[], skip: number, quantity: number): Lot[] {
  const result: Lot[] = [];
  let toSkip = skip;
  let left = quantity;
  for (const lot of lots) {
    const passed = Math.min(toSkip, lot.quantity);
    toSkip = round(toSkip - passed);
    const taken = Math.min(left, round(lot.quantity - passed));
    if (taken <= 0) continue;
    result.push({ ...lot, quantity: taken });
    left = round(left - taken);
    if (left <= 0) break;
  }
  if (left > 0) result.push({ batchNumber: null, expiresAt: null, manufacturedAt: null, quantity: left });
  return result;
}
