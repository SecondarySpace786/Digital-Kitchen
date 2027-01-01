export type FulfillmentKind = "DINE_IN" | "DELIVERY" | "TAKEAWAY" | "PICKUP" | "COUNTER";

export interface OrderPlace {
  kind: FulfillmentKind;
  label: string;
  isPhysicalTable: boolean;
  badgeClass: string;
}

const BADGES: Record<FulfillmentKind, string> = {
  DELIVERY: "bg-sky-50 text-sky-700 border border-sky-200",
  PICKUP: "bg-teal-50 text-teal-700 border border-teal-200",
  TAKEAWAY: "bg-purple-50 text-purple-700 border border-purple-200",
  DINE_IN: "bg-amber-50 text-amber-800 border border-amber-200",
  COUNTER: "bg-zinc-100 text-zinc-700 border border-zinc-200",
};
const LABELS = { DELIVERY: "Delivery", PICKUP: "Pickup", TAKEAWAY: "Takeaway", COUNTER: "Counter" } as const;

/** Names some restaurants or older data gave to "tables" that are not tables, such as DELIVERY-01. */
const NOT_A_TABLE = /^(DELIVERY|TAKE-?AWAY|PICK-?UP|ONLINE|COUNTER|POS|WALK-?IN|NULL|UNDEFINED)([-_ ]?\d+)?$/;

/** A "table" with such a name would be counted in floor plans, seating and capacity. */
export const isTableName = (name: string) => !NOT_A_TABLE.test(name.trim().toUpperCase());

const place = (kind: FulfillmentKind, label: string): OrderPlace => ({ kind, label, isPhysicalTable: kind === "DINE_IN", badgeClass: BADGES[kind] });

/** Says where an order belongs. The word "Table" is used only for a real table. */
export function orderPlace(order: { orderType?: string | null; tableNumber?: string | null }): OrderPlace {
  const type = (order.orderType ?? "").trim().toUpperCase();
  const name = (order.tableNumber ?? "").trim().replace(/^(table\s+)+/i, "");
  const fake = name.toUpperCase().match(NOT_A_TABLE)?.[1].replace("-", "");
  for (const kind of ["DELIVERY", "PICKUP", "TAKEAWAY"] as const) {
    if (type === kind || (type !== "DINE_IN" && fake === kind)) return place(kind, LABELS[kind]);
  }
  if (name && !fake) return place("DINE_IN", `Table ${name}`);
  return place("COUNTER", LABELS.COUNTER);
}

export const placeLabel = (orderType: string | null | undefined, tableNumber?: string | null) => orderPlace({ orderType, tableNumber }).label;

const COMMON: Record<string, string> = {
  PENDING_APPROVAL: "Pending approval", APPROVED: "Approved", PREPARING: "Preparing", READY: "Ready", SERVED: "Served", COMPLETED: "Completed", CANCELLED: "Cancelled",
};
const BY_TYPE: Record<string, Record<string, string>> = {
  DELIVERY: { READY: "Ready for dispatch", SERVED: "Handed to rider" },
  TAKEAWAY: { READY: "Ready for pickup", SERVED: "Collected" },
  PICKUP: { READY: "Ready for pickup", SERVED: "Collected" },
};
const TRIP: Record<string, string> = {
  ASSIGNED: "Rider assigned", PICKED_UP: "Out for delivery", ON_THE_WAY: "Out for delivery", DELIVERED: "Delivered", FAILED: "Delivery failed",
};

/** The word staff see for a status. Cooked food is not delivered food, so a delivery follows its rider once there is one. */
export function orderStatusLabel(status: string, orderType?: string | null, deliveryStatus?: string | null) {
  const type = (orderType ?? "").toUpperCase();
  const kitchenDone = status === "READY" || status === "SERVED";
  if (type === "DELIVERY" && kitchenDone && deliveryStatus && TRIP[deliveryStatus]) return TRIP[deliveryStatus];
  return BY_TYPE[type]?.[status] ?? COMMON[status] ?? status.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

/** The button that ends the kitchen's part. A delivery has none: its rider and the delivery screen move it on. */
export const servedAction = (orderType?: string | null) =>
  orderType === "DELIVERY" ? null : orderType === "TAKEAWAY" || orderType === "PICKUP" ? "Mark collected" : "Mark served";
