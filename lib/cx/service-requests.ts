import { LEGACY_COMPLAINT_PREFIX } from "@/lib/cx/complaints";
import type { Prisma, ServiceRequestStatus, ServiceRequestType } from "@prisma/client";

export type RequestKind =
  | "WAITER" | "WATER" | "TISSUES" | "CUTLERY" | "SAUCES" | "PLATES"
  | "CLEANING" | "BILL" | "PAYMENT_HELP" | "ISSUE" | "OTHER";

export type RequestStage = "REQUESTED" | "ACKNOWLEDGED" | "ON_THE_WAY" | "COMPLETED" | "CANCELLED";

export const REQUEST_KIND_META: Record<RequestKind, { label: string; type: ServiceRequestType }> = {
  WAITER: { label: "Call Waiter", type: "WAITER_CALL" },
  WATER: { label: "Water", type: "WATER" },
  TISSUES: { label: "Tissues", type: "OTHER" },
  CUTLERY: { label: "Cutlery", type: "CUTLERY" },
  SAUCES: { label: "Sauces", type: "OTHER" },
  PLATES: { label: "Extra Plates", type: "OTHER" },
  CLEANING: { label: "Cleaning", type: "OTHER" },
  BILL: { label: "Bill", type: "BILL" },
  PAYMENT_HELP: { label: "Payment Assistance", type: "OTHER" },
  ISSUE: { label: "Report an Issue", type: "OTHER" },
  OTHER: { label: "Other", type: "OTHER" },
};

export const REQUEST_KINDS = Object.keys(REQUEST_KIND_META) as RequestKind[];

const KIND_OF_TYPE: Record<ServiceRequestType, RequestKind> = {
  WAITER_CALL: "WAITER", WATER: "WATER", CUTLERY: "CUTLERY", BILL: "BILL", OTHER: "OTHER",
};
export const kindOfType = (type: ServiceRequestType) => KIND_OF_TYPE[type];

const STAGE_ORDER: RequestStage[] = ["REQUESTED", "ACKNOWLEDGED", "ON_THE_WAY", "COMPLETED"];
export const isOpenStage = (stage: string) => stage !== "COMPLETED" && stage !== "CANCELLED";

/** Requests only move forward, and can be cancelled until they are finished. */
export const canMoveRequest = (from: RequestStage, to: RequestStage) =>
  isOpenStage(from) && (to === "CANCELLED" || STAGE_ORDER.indexOf(to) > STAGE_ORDER.indexOf(from));

export const STATUS_OF_STAGE: Record<RequestStage, ServiceRequestStatus> = {
  REQUESTED: "OPEN", ACKNOWLEDGED: "ACKNOWLEDGED", ON_THE_WAY: "ACKNOWLEDGED", COMPLETED: "RESOLVED", CANCELLED: "RESOLVED",
};
export const STAGE_OF_STATUS: Record<ServiceRequestStatus, RequestStage> = {
  OPEN: "REQUESTED", ACKNOWLEDGED: "ACKNOWLEDGED", RESOLVED: "COMPLETED",
};

export const STAGE_TIME = {
  ACKNOWLEDGED: "acknowledgedAt", ON_THE_WAY: "onTheWayAt", COMPLETED: "completedAt", CANCELLED: "cancelledAt",
} as const;

/** Leaves out complaints that older versions stored as service requests: they are confidential. */
export const REAL_REQUEST = {
  OR: [{ message: null }, { NOT: { message: { startsWith: LEGACY_COMPLAINT_PREFIX } } }],
} satisfies Prisma.ServiceRequestWhereInput;
