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
  | "DISCOUNT"
  | "VOUCHER"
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

export const RECOVERY_ACTIONS: Array<{ type: RecoveryActionType; label: string }> = [
  { type: "APOLOGY", label: "Personal Apology" },
  { type: "MANAGER_MEETING", label: "Manager Meeting" },
  { type: "PRIORITY_ATTENTION", label: "Priority Attention" },
  { type: "COMPLIMENTARY_DRINK", label: "Complimentary Drink" },
  { type: "COMPLIMENTARY_DESSERT", label: "Complimentary Dessert" },
  { type: "REPLACEMENT_DISH", label: "Replacement Dish" },
  { type: "DISCOUNT", label: "Authorized Discount" },
  { type: "VOUCHER", label: "Discount Voucher" },
  { type: "PARTIAL_REFUND", label: "Partial Refund" },
  { type: "FULL_REFUND", label: "Full Refund" },
  { type: "FOLLOW_UP_CALL", label: "Follow-up Call" },
  { type: "CUSTOM", label: "Custom Recovery" },
];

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

export interface EscalationConfig {
  enabled: boolean;
  supervisorMinutes: number;
  managerMinutes: number;
  ownerMinutes: number;
  followUpExpiryDays: number;
  recurringThreshold: number;
  compensationApprovalLimit: number;
  recognitionEnabled: boolean;
  kitchenInstructionsEnabled: boolean;
  deliveryInstructionsEnabled: boolean;
  bookingAlertsEnabled: boolean;
  posAlertsEnabled: boolean;
}

export const DEFAULT_ESCALATION_CONFIG: EscalationConfig = {
  enabled: true,
  supervisorMinutes: 5,
  managerMinutes: 10,
  ownerMinutes: 20,
  followUpExpiryDays: 90,
  recurringThreshold: 3,
  compensationApprovalLimit: 1500,
  recognitionEnabled: true,
  kitchenInstructionsEnabled: true,
  deliveryInstructionsEnabled: true,
  bookingAlertsEnabled: true,
  posAlertsEnabled: true,
};

export function evaluateEscalationLevel(
  createdAtIso: string,
  status: ComplaintWorkflowStatus,
  priority: ComplaintPriority,
  config: EscalationConfig = DEFAULT_ESCALATION_CONFIG,
  nowMs = Date.now()
): "NONE" | "SUPERVISOR" | "MANAGER" | "OWNER" {
  if (!config.enabled) return "NONE";
  if (status === "RESOLVED" || status === "CLOSED") return "NONE";
  if (priority === "CRITICAL" && status === "NEW") return "OWNER";

  const elapsedMinutes = Math.max(0, (nowMs - new Date(createdAtIso).getTime()) / 60_000);
  if (elapsedMinutes >= config.ownerMinutes) return "OWNER";
  if (elapsedMinutes >= config.managerMinutes) return "MANAGER";
  if (elapsedMinutes >= config.supervisorMinutes && status === "NEW") return "SUPERVISOR";
  return "NONE";
}

export interface RecurringDishIssue {
  dishName: string;
  count: number;
  topCategories: Array<{ category: string; count: number }>;
  complaintRatePer100Orders: number | null;
}

export function detectRecurringDishIssues(
  complaints: readonly { dishName?: string | null; category: string }[],
  totalOrdersCount: number,
  threshold = 3
): RecurringDishIssue[] {
  const map = new Map<string, { count: number; cats: Map<string, number> }>();
  for (const c of complaints) {
    const dish = c.dishName?.trim();
    if (!dish) continue;
    const entry = map.get(dish) ?? { count: 0, cats: new Map() };
    entry.count += 1;
    entry.cats.set(c.category, (entry.cats.get(c.category) ?? 0) + 1);
    map.set(dish, entry);
  }

  return Array.from(map.entries())
    .filter(([, entry]) => entry.count >= threshold)
    .map(([dishName, entry]) => ({
      dishName,
      count: entry.count,
      topCategories: Array.from(entry.cats.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 3),
      complaintRatePer100Orders:
        totalOrdersCount > 0
          ? Math.round((entry.count / totalOrdersCount) * 10000) / 100
          : null,
    }))
    .sort((a, b) => b.count - a.count);
}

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

export function serializeComplaintPayload(payload: ComplaintV2Payload): string {
  return `${COMPLAINT_V2_PREFIX}${JSON.stringify(payload)}`;
}

export function generateComplaintReference(sequenceNumber = 1): string {
  const year = new Date().getFullYear();
  const suffix = String(sequenceNumber).padStart(4, "0");
  return `CMP-${year}-${suffix}`;
}
