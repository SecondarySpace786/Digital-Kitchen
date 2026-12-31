import type { DeliveryStatus, OrderStatus } from "@prisma/client";

export type RiderStep = "NONE" | "OFFERED" | "ACCEPTED" | "AT_RESTAURANT";
export type Leg = "WAITING" | "PICKED_UP" | "ON_THE_WAY" | "ARRIVING" | "DELIVERED" | "FAILED" | "RETURNING" | "RETURNED" | "CANCELLED";

export const STAGES = {
  RECEIVED: "Order received",
  AWAITING_APPROVAL: "Awaiting approval",
  SCHEDULED: "Scheduled",
  CONFIRMED: "Confirmed",
  PREPARING: "Preparing",
  READY: "Ready for pickup",
  AWAITING_RIDER: "Awaiting rider",
  RIDER_ASSIGNED: "Rider assigned",
  RIDER_ACCEPTED: "Rider accepted",
  RIDER_ARRIVED: "Rider at restaurant",
  PICKED_UP: "Picked up",
  OUT_FOR_DELIVERY: "Out for delivery",
  ARRIVING: "Arriving soon",
  DELIVERED: "Delivered",
  FAILED: "Delivery failed",
  RETURNING: "Returning to restaurant",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
} as const;

export type Stage = keyof typeof STAGES;

export interface StageFacts {
  order: OrderStatus;
  riderStep: RiderStep;
  leg: Leg;
  /** Scheduled for later and not yet sent to the kitchen. */
  held?: boolean;
  /** An online payment that must arrive before staff look at the order. */
  awaitingPayment?: boolean;
  /** Dispatch already looked for a rider without success. */
  searching?: boolean;
}

const LEG_STAGE: Partial<Record<Leg, Stage>> = {
  PICKED_UP: "PICKED_UP", ON_THE_WAY: "OUT_FOR_DELIVERY", ARRIVING: "ARRIVING", DELIVERED: "DELIVERED",
  FAILED: "FAILED", RETURNING: "RETURNING", RETURNED: "RETURNED", CANCELLED: "CANCELLED",
};

/** One headline for a delivery. The kitchen, the rider, the trip and the payment each keep their own state. */
export function stageOf({ order, riderStep, leg, held, awaitingPayment, searching }: StageFacts): Stage {
  if (order === "CANCELLED" && leg === "WAITING") return "CANCELLED";
  const moving = LEG_STAGE[leg];
  if (moving) return moving;
  if (order === "PENDING_APPROVAL") return awaitingPayment ? "RECEIVED" : "AWAITING_APPROVAL";
  if (held) return "SCHEDULED";
  if (riderStep === "AT_RESTAURANT") return "RIDER_ARRIVED";
  if (riderStep === "ACCEPTED") return "RIDER_ACCEPTED";
  if (riderStep === "OFFERED") return "RIDER_ASSIGNED";
  if (order === "APPROVED") return "CONFIRMED";
  if (order === "PREPARING") return "PREPARING";
  return searching ? "AWAITING_RIDER" : "READY";
}

export const KITCHEN_LABEL: Record<OrderStatus, string> = {
  PENDING_APPROVAL: "Not approved yet", APPROVED: "Waiting for kitchen", PREPARING: "Cooking", READY: "Food ready",
  SERVED: "Handed over", COMPLETED: "Handed over", CANCELLED: "Cancelled",
};

const NEXT: Record<Leg, Leg[]> = {
  WAITING: ["PICKED_UP", "CANCELLED"],
  PICKED_UP: ["ON_THE_WAY", "FAILED"],
  ON_THE_WAY: ["ARRIVING", "DELIVERED", "FAILED"],
  ARRIVING: ["DELIVERED", "FAILED"],
  DELIVERED: [],
  FAILED: ["RETURNING", "RETURNED", "WAITING", "CANCELLED"],
  RETURNING: ["RETURNED"],
  RETURNED: ["WAITING", "CANCELLED"],
  CANCELLED: [],
};

export const canMoveLeg = (from: Leg, to: Leg) => NEXT[from].includes(to);
export const nextLegs = (from: Leg) => NEXT[from];

/** Food is on the road or on its way back. */
export const TRAVELLING: Leg[] = ["PICKED_UP", "ON_THE_WAY", "ARRIVING"];
/** The rider still has work to do for this delivery. */
export const RIDER_BUSY: Leg[] = ["WAITING", ...TRAVELLING, "FAILED", "RETURNING"];
export const isOver = (leg: Leg, closed: boolean) => leg === "DELIVERED" || leg === "CANCELLED" || (leg === "RETURNED" && closed) || (leg === "FAILED" && closed);

/** The older single status, kept up to date for screens and reports that still read it. */
export function legacyStatus({ order, riderStep, leg }: Pick<StageFacts, "order" | "riderStep" | "leg">): DeliveryStatus {
  if (leg === "PICKED_UP") return "PICKED_UP";
  if (leg === "ON_THE_WAY" || leg === "ARRIVING") return "ON_THE_WAY";
  if (leg === "DELIVERED") return "DELIVERED";
  if (leg === "CANCELLED" || order === "CANCELLED") return "CANCELLED";
  if (leg !== "WAITING") return "FAILED";
  if (riderStep !== "NONE") return "ASSIGNED";
  if (order === "PREPARING") return "PREPARING";
  return order === "READY" ? "READY_FOR_PICKUP" : "PENDING";
}

/** Reads a delivery made before separate states existed. */
export function legOfLegacy(status: DeliveryStatus): { leg: Leg; riderStep: RiderStep } {
  switch (status) {
    case "ASSIGNED": return { leg: "WAITING", riderStep: "ACCEPTED" };
    case "PICKED_UP": return { leg: "PICKED_UP", riderStep: "ACCEPTED" };
    case "ON_THE_WAY": return { leg: "ON_THE_WAY", riderStep: "ACCEPTED" };
    case "DELIVERED": return { leg: "DELIVERED", riderStep: "ACCEPTED" };
    case "FAILED": return { leg: "FAILED", riderStep: "ACCEPTED" };
    case "CANCELLED": return { leg: "CANCELLED", riderStep: "NONE" };
    default: return { leg: "WAITING", riderStep: "NONE" };
  }
}

export const FAILURE_REASONS = {
  CUSTOMER_UNAVAILABLE: "Customer not there",
  WRONG_ADDRESS: "Wrong address",
  UNREACHABLE: "Customer does not answer",
  REFUSED: "Customer refused the order",
  VEHICLE: "Vehicle problem",
  WEATHER: "Bad weather",
  DAMAGED: "Food damaged",
  PAYMENT: "Payment problem",
  OTHER: "Other",
} as const;
export type FailureReason = keyof typeof FAILURE_REASONS;

export const RIDER_STATUS = {
  OFFLINE: "Offline", ONLINE: "Online", AVAILABLE: "Available", BUSY: "Busy", PICKING_UP: "Picking up",
  OUT_FOR_DELIVERY: "Out for delivery", RETURNING: "Returning", ON_BREAK: "On break", UNAVAILABLE: "Unavailable",
} as const;
export type RiderStatusKey = keyof typeof RIDER_STATUS;

/** States a rider chooses. All others follow from the work they have. */
export const CHOSEN_STATUS = ["OFFLINE", "ON_BREAK", "UNAVAILABLE"] as const;
export const canTakeWork = (status: string) => !(CHOSEN_STATUS as readonly string[]).includes(status);

export function workingStatus(current: string, jobs: { leg: Leg; riderStep: RiderStep }[], maxActive: number): RiderStatusKey {
  if (jobs.some((j) => TRAVELLING.includes(j.leg))) return "OUT_FOR_DELIVERY";
  if (jobs.some((j) => j.leg === "RETURNING" || j.leg === "FAILED")) return "RETURNING";
  if (!canTakeWork(current)) return current as RiderStatusKey;
  if (jobs.some((j) => j.leg === "WAITING" && (j.riderStep === "ACCEPTED" || j.riderStep === "AT_RESTAURANT"))) return "PICKING_UP";
  return jobs.length >= maxActive ? "BUSY" : "AVAILABLE";
}
