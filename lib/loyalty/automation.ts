/**
 * Phase 07 — Smart Customer Segmentation, WHEN → IF → THEN Automations & Message Templates
 */

export interface SegmentCustomer {
  id: string;
  name: string | null;
  totalVisits: number;
  totalSpend: number;
  loyaltyPoints: number;
  daysSinceLastVisit: number;
  marketingOptIn: boolean;
}

export interface SegmentRule {
  id: string;
  name: string;
  minVisits?: number;
  minSpend?: number;
  minPoints?: number;
  inactiveDays?: number;
}

export const DEFAULT_SEGMENTS: SegmentRule[] = [
  { id: "new", name: "New Customers", minVisits: 1 },
  { id: "returning", name: "Returning Customers", minVisits: 2 },
  { id: "regular", name: "Regulars (5+ visits)", minVisits: 5 },
  { id: "vip", name: "High Spenders (25k+)", minSpend: 25000 },
  { id: "winback_30", name: "Inactive 30+ Days", inactiveDays: 30 },
  { id: "winback_60", name: "Inactive 60+ Days", inactiveDays: 60 },
];

export function evaluateSegment(
  customers: readonly SegmentCustomer[],
  rule: SegmentRule
): { matching: SegmentCustomer[]; optedInRecipients: SegmentCustomer[]; excludedOptOutCount: number } {
  const matching = customers.filter((c) => {
    if (rule.minVisits != null && c.totalVisits < rule.minVisits) return false;
    if (rule.minSpend != null && c.totalSpend < rule.minSpend) return false;
    if (rule.minPoints != null && c.loyaltyPoints < rule.minPoints) return false;
    if (rule.inactiveDays != null && c.daysSinceLastVisit < rule.inactiveDays) return false;
    return true;
  });

  const optedInRecipients = matching.filter((c) => c.marketingOptIn);
  return {
    matching,
    optedInRecipients,
    excludedOptOutCount: matching.length - optedInRecipients.length,
  };
}

export type AutomationTrigger =
  | "LOYALTY_JOIN"
  | "FIRST_ORDER"
  | "ORDER_COMPLETED"
  | "SPEND_THRESHOLD"
  | "TIER_UPGRADE"
  | "BIRTHDAY"
  | "INACTIVE_DAYS"
  | "STAMP_COMPLETED"
  | "REFERRAL_COMPLETED";

export type AutomationAction =
  | "AWARD_POINTS"
  | "ISSUE_COUPON"
  | "UNLOCK_REWARD"
  | "QUEUE_EMAIL"
  | "QUEUE_WHATSAPP"
  | "NOTIFY_STAFF";

export interface AutomationRule {
  id: string;
  name: string;
  trigger: AutomationTrigger;
  conditionLabel: string;
  action: AutomationAction;
  actionValue: string;
  enabled: boolean;
  runsCount: number;
}

export const DEFAULT_AUTOMATIONS: AutomationRule[] = [
  {
    id: "auto_first_order",
    name: "First Order Welcome Bonus",
    trigger: "FIRST_ORDER",
    conditionLabel: "First completed order",
    action: "AWARD_POINTS",
    actionValue: "25 points",
    enabled: true,
    runsCount: 0,
  },
  {
    id: "auto_birthday",
    name: "Birthday Dessert Offer",
    trigger: "BIRTHDAY",
    conditionLabel: "Opted-in birthday guest",
    action: "ISSUE_COUPON",
    actionValue: "BDAY15",
    enabled: true,
    runsCount: 0,
  },
  {
    id: "auto_winback_30",
    name: "30-Day Win-Back Reminder",
    trigger: "INACTIVE_DAYS",
    conditionLabel: "Inactive ≥ 30 days & opted in",
    action: "QUEUE_WHATSAPP",
    actionValue: "COMEBACK10",
    enabled: false,
    runsCount: 0,
  },
];

export const TEMPLATE_PLACEHOLDERS = [
  "customer_name",
  "restaurant_name",
  "membership_level",
  "available_points",
  "reward_name",
  "coupon_code",
  "discount_value",
  "expiry_date",
  "order_count",
  "ordering_link",
] as const;

export function renderMessageTemplate(
  template: string,
  variables: Partial<Record<(typeof TEMPLATE_PLACEHOLDERS)[number], string | number>>
): { rendered: string; missingPlaceholders: string[] } {
  const missing: string[] = [];
  const rendered = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = variables[key as keyof typeof variables];
    if (val === undefined || val === null || val === "") {
      missing.push(key);
      return "";
    }
    return String(val);
  });
  return { rendered, missingPlaceholders: Array.from(new Set(missing)) };
}
