import type { OrgPermission } from "./roles";

export const FUNDS_STATUSES = {
  REQUESTED: { label: "Waiting for approval", tone: "amber" },
  SENT: { label: "Sent", tone: "violet" },
  RECEIVED: { label: "Received", tone: "green" },
  DISPUTED: { label: "Difference to settle", tone: "red" },
  REJECTED: { label: "Rejected", tone: "red" },
  CANCELLED: { label: "Cancelled", tone: "zinc" },
} as const;
export type FundsStatus = keyof typeof FUNDS_STATUSES;

export type FundsStep = "approve" | "reject" | "cancel" | "receive" | "settle";

interface Facts { status: string; from: readonly OrgPermission[]; to: readonly OrgPermission[] }

/** Head office approves. The branch that gets the money confirms what arrived. */
export function fundsSteps({ status, from, to }: Facts): FundsStep[] {
  const steps: FundsStep[] = [];
  const approver = from.includes("funds.approve");
  if (status === "REQUESTED") {
    if (approver) steps.push("approve", "reject");
    if (from.includes("funds.request") || to.includes("funds.request")) steps.push("cancel");
  }
  if (status === "SENT" && (to.includes("funds.request") || to.includes("funds.approve"))) steps.push("receive");
  if (status === "DISPUTED" && approver && to.includes("funds.approve")) steps.push("settle");
  return steps;
}
