export type ComplaintPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type ComplaintWorkflowStatus =
  | "NEW"
  | "ACKNOWLEDGED"
  | "ASSIGNED"
  | "UNDER_INVESTIGATION"
  | "IN_PROGRESS"
  | "AWAITING_CUSTOMER"
  | "AWAITING_MANAGER_APPROVAL"
  | "RESOLVED"
  | "CLOSED"
  | "REOPENED";

export type ComplaintSource =
  | "QR_FORM"
  | "GUEST_REVIEW"
  | "IN_PERSON"
  | "PHONE"
  | "WHATSAPP"
  | "EMAIL"
  | "DELIVERY"
  | "POS"
  | "MANAGER_OBSERVATION"
  | "OTHER";

export type RecoveryActionType =
  | "APOLOGY"
  | "MANAGER_MEETING"
  | "PRIORITY_ATTENTION"
  | "COMPLIMENTARY_DRINK"
  | "COMPLIMENTARY_DESSERT"
  | "REPLACEMENT_DISH"
  | "PERCENT_DISCOUNT"
  | "FIXED_DISCOUNT"
  | "PARTIAL_REFUND"
  | "FULL_REFUND"
  | "CUSTOM"
  | "FOLLOW_UP_CALL";

export type FollowUpOutcome =
  | "SATISFIED"
  | "PARTIALLY_SATISFIED"
  | "STILL_DISSATISFIED"
  | "UNABLE_TO_CONTACT"
  | "FURTHER_INVESTIGATION"
  | "MANAGER_INTERVENTION";

export const COMPLAINT_PRIORITIES: ComplaintPriority[] = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
];

export const COMPLAINT_WORKFLOW_STATUSES: ComplaintWorkflowStatus[] = [
  "NEW",
  "ACKNOWLEDGED",
  "ASSIGNED",
  "UNDER_INVESTIGATION",
  "IN_PROGRESS",
  "AWAITING_CUSTOMER",
  "AWAITING_MANAGER_APPROVAL",
  "RESOLVED",
  "CLOSED",
  "REOPENED",
];

export const COMPLAINT_CATEGORY_GROUPS: Array<{
  group: string;
  items: string[];
}> = [
  {
    group: "Food Quality",
    items: [
      "Cold food",
      "Overcooked food",
      "Undercooked food",
      "Incorrect taste",
      "Poor presentation",
      "Incorrect portion size",
      "Food freshness",
      "Food safety concern",
      "Allergy-related concern",
    ],
  },
  {
    group: "Service",
    items: [
      "Slow service",
      "Waiter unavailable",
      "Staff behaviour",
      "Poor communication",
      "Incorrect service",
      "Delayed bill",
    ],
  },
  {
    group: "Order Issues",
    items: [
      "Incorrect dish",
      "Missing item",
      "Incorrect customization",
      "Duplicate item",
      "Cancelled order",
      "Delayed order",
    ],
  },
  {
    group: "Payment & Billing",
    items: [
      "Incorrect bill",
      "Duplicate charge",
      "Incorrect discount",
      "Payment issue",
      "Refund delay",
    ],
  },
  {
    group: "Delivery",
    items: [
      "Late delivery",
      "Damaged packaging",
      "Missing delivery items",
      "Incorrect delivery",
      "Food temperature",
      "Delivery staff behaviour",
    ],
  },
  {
    group: "Environment",
    items: [
      "Cleanliness",
      "Seating arrangement",
      "Noise",
      "Air conditioning",
      "Table condition",
      "Washroom cleanliness",
    ],
  },
  {
    group: "Bookings",
    items: [
      "Incorrect booking",
      "Reservation delay",
      "Table unavailable",
      "Incorrect seating capacity",
    ],
  },
  {
    group: "Other",
    items: ["General feedback", "Suggestions", "Other complaints"],
  },
];

export type RecoveryEffect = "NONE" | "FREE_ITEM" | "DISCOUNT" | "REFUND";

export const RECOVERY_ACTIONS: Array<{ type: RecoveryActionType; label: string; effect: RecoveryEffect }> = [
  { type: "APOLOGY", label: "Personal Apology", effect: "NONE" },
  { type: "MANAGER_MEETING", label: "Manager Meeting", effect: "NONE" },
  { type: "PRIORITY_ATTENTION", label: "Priority Attention", effect: "NONE" },
  { type: "COMPLIMENTARY_DRINK", label: "Complimentary Drink", effect: "FREE_ITEM" },
  { type: "COMPLIMENTARY_DESSERT", label: "Complimentary Dessert", effect: "FREE_ITEM" },
  { type: "REPLACEMENT_DISH", label: "Replacement Dish", effect: "FREE_ITEM" },
  { type: "PERCENT_DISCOUNT", label: "Percentage Discount", effect: "DISCOUNT" },
  { type: "FIXED_DISCOUNT", label: "Fixed Discount", effect: "DISCOUNT" },
  { type: "PARTIAL_REFUND", label: "Partial Refund", effect: "REFUND" },
  { type: "FULL_REFUND", label: "Full Refund", effect: "REFUND" },
  { type: "FOLLOW_UP_CALL", label: "Follow-up Call", effect: "NONE" },
  { type: "CUSTOM", label: "Custom Recovery", effect: "NONE" },
];

export const recoveryAction = (type: string) => RECOVERY_ACTIONS.find((action) => action.type === type);

export const FOLLOW_UP_OUTCOMES: Array<{ value: FollowUpOutcome; label: string }> = [
  { value: "SATISFIED", label: "Satisfied" },
  { value: "PARTIALLY_SATISFIED", label: "Partially satisfied" },
  { value: "STILL_DISSATISFIED", label: "Still dissatisfied" },
  { value: "UNABLE_TO_CONTACT", label: "Unable to contact" },
  { value: "FURTHER_INVESTIGATION", label: "Further investigation" },
  { value: "MANAGER_INTERVENTION", label: "Manager intervention" },
];

export const COMPLAINT_SOURCES: ComplaintSource[] = [
  "QR_FORM", "GUEST_REVIEW", "IN_PERSON", "PHONE", "WHATSAPP", "EMAIL", "DELIVERY", "POS", "MANAGER_OBSERVATION", "OTHER",
];

export const CLOSED_COMPLAINTS: ComplaintWorkflowStatus[] = ["RESOLVED", "CLOSED"];
export const isOpenComplaint = (status: string) => !CLOSED_COMPLAINTS.includes(status as ComplaintWorkflowStatus);

/** Finished complaints can only be closed or reopened; an open one never goes back to New. */
export function canMoveComplaint(from: string, to: string): boolean {
  if (from === to || to === "NEW") return false;
  if (from === "CLOSED") return to === "REOPENED";
  if (from === "RESOLVED") return to === "CLOSED" || to === "REOPENED";
  return to !== "REOPENED";
}

export const nextStatuses = (from: string) => COMPLAINT_WORKFLOW_STATUSES.filter((to) => canMoveComplaint(from, to));

export const groupOfCategory = (category: string) =>
  COMPLAINT_CATEGORY_GROUPS.find((g) => g.items.includes(category))?.group ?? "Other";

/** Complaints as a percentage of the orders that could have led to one. Null when there were none. */
export const complaintRate = (complaints: number, eligibleOrders: number) =>
  eligibleOrders > 0 ? Math.round((complaints / eligibleOrders) * 10_000) / 100 : null;

/** Reads complaints that older versions stored inside service requests. */
export const LEGACY_COMPLAINT_PREFIX = "[COMPLAINT";

export interface ComplaintStatusHistoryEntry {
  from: string;
  to: ComplaintWorkflowStatus;
  by: string;
  at: string;
  note?: string;
}

export interface RecoveryRecord {
  id: string;
  actionType: RecoveryActionType;
  reason: string;
  financialValue: number;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  approvedBy?: string;
  completed: boolean;
  createdAt: string;
}

export interface FollowUpRecord {
  id: string;
  dueAt: string;
  assignedTo?: string;
  outcome?: FollowUpOutcome;
  note?: string;
  completed: boolean;
  completedAt?: string;
}

export interface ComplaintV2Payload {
  v: 2;
  reference: string;
  title: string;
  category: string;
  priority: ComplaintPriority;
  status: ComplaintWorkflowStatus;
  source: ComplaintSource;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  orderNumber?: string | null;
  dishName?: string | null;
  stationName?: string | null;
  description: string;
  internalNotes: string;
  publicResolution: string;
  assignedStaffName?: string | null;
  history: ComplaintStatusHistoryEntry[];
  recoveries: RecoveryRecord[];
  followUps: FollowUpRecord[];
}

export const COMPLAINT_V2_PREFIX = "[COMPLAINT_V2]";
export const COMPLAINT_V1_PREFIX = "[COMPLAINT:";

export function parseComplaintPayload(raw: string | null): ComplaintV2Payload | null {
  if (!raw) return null;

  if (raw.startsWith(COMPLAINT_V2_PREFIX)) {
    try {
      const parsed = JSON.parse(raw.slice(COMPLAINT_V2_PREFIX.length).trim()) as ComplaintV2Payload;
      if (parsed && parsed.v === 2 && parsed.reference) return parsed;
    } catch {
      return null;
    }
  }

  if (raw.startsWith(COMPLAINT_V1_PREFIX)) {
    const endIdx = raw.indexOf("]");
    if (endIdx === -1) return null;
    const header = raw.slice(COMPLAINT_V1_PREFIX.length, endIdx);
    const [reference = "", category = "Other", oldStatus = "SUBMITTED"] = header.split("|");
    const rest = raw.slice(endIdx + 1).trim();
    const noteMarker = "\nRESOLUTION:";
    const noteIdx = rest.indexOf(noteMarker);
    const description = noteIdx === -1 ? rest : rest.slice(0, noteIdx).trim();
    const resolutionNote = noteIdx === -1 ? "" : rest.slice(noteIdx + noteMarker.length).trim();

    const mappedStatus: ComplaintWorkflowStatus =
      oldStatus === "SUBMITTED"
        ? "NEW"
        : oldStatus === "ACKNOWLEDGED" ||
            oldStatus === "IN_PROGRESS" ||
            oldStatus === "RESOLVED" ||
            oldStatus === "CLOSED"
          ? oldStatus
          : "NEW";

    return {
      v: 2,
      reference,
      title: category,
      category,
      priority: "MEDIUM",
      status: mappedStatus,
      source: "QR_FORM",
      description,
      internalNotes: resolutionNote,
      publicResolution: resolutionNote,
      history: [],
      recoveries: [],
      followUps: [],
    };
  }

  return null;
}

/** "UNDER_INVESTIGATION" as "Under investigation". */
export const complaintStatusLabel = (value: string) => {
  const words = value.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
