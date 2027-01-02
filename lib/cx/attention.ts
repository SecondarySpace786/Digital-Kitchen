import type { AccessSubject } from "@/lib/access";
import { can, isOwner } from "@/lib/access";
import { isOpenComplaint } from "@/lib/cx/complaints";
import type { ComplaintSettings } from "@/lib/cx/complaint-settings";
import type { ServiceAttentionState } from "@/lib/cx/recognition";

export interface AttentionComplaint {
  id: string;
  category: string;
  categoryGroup: string;
  status: string;
  priority: string;
  satisfaction: string | null;
  resolvedAt: Date | null;
  followUps: { completedAt: Date | null }[];
  /** The branch it happened in, when that is not this one. */
  branch?: string;
}

export interface Attention {
  state: ServiceAttentionState;
  /** The complaints that still matter today. */
  active: AttentionComplaint[];
}

const RANK: ServiceAttentionState[] = ["NORMAL", "RECOVERED", "FOLLOW_UP_PENDING", "ATTENTION_REQUIRED", "CRITICAL"];

function stateOf(complaint: AttentionComplaint, attentionDays: number, now: Date): ServiceAttentionState {
  if (isOpenComplaint(complaint.status)) return complaint.priority === "CRITICAL" ? "CRITICAL" : "ATTENTION_REQUIRED";
  const age = complaint.resolvedAt ? (now.getTime() - complaint.resolvedAt.getTime()) / 86_400_000 : Infinity;
  if (age > attentionDays) return "NORMAL";
  if (complaint.satisfaction === "SATISFIED") return "RECOVERED";
  return complaint.followUps.some((f) => !f.completedAt) ? "FOLLOW_UP_PENDING" : "RECOVERED";
}

export const needsAttention = (state: ServiceAttentionState) => RANK.indexOf(state) >= RANK.indexOf("FOLLOW_UP_PENDING");

/** A customer's current service state. Old complaints stay in history but stop counting here. */
export function attentionOf(complaints: AttentionComplaint[], attentionDays: number, now: Date): Attention {
  const states = complaints.map((complaint) => ({ complaint, state: stateOf(complaint, attentionDays, now) }));
  const state = states.reduce<ServiceAttentionState>((top, s) => (RANK.indexOf(s.state) > RANK.indexOf(top) ? s.state : top), "NORMAL");
  return { state, active: states.filter((s) => needsAttention(s.state)).map((s) => s.complaint) };
}

export type Audience = "OWNER" | "MANAGEMENT" | "FLOOR" | "KITCHEN" | "DELIVERY" | "BILLING" | "RECEPTION" | "FINANCE";

const AUDIENCE_RULES: [Audience, (viewer: AccessSubject) => boolean][] = [
  ["OWNER", (v) => isOwner(v.role)],
  ["MANAGEMENT", (v) => can(v, "complaints.view")],
  ["FLOOR", (v) => can(v, "orders.serve")],
  ["KITCHEN", (v) => can(v, "kitchen.view")],
  ["DELIVERY", (v) => can(v, "delivery.view")],
  ["BILLING", (v) => can(v, "payments.process")],
  ["RECEPTION", (v) => can(v, "reservations.manage")],
  ["FINANCE", (v) => can(v, "finance.approve", "finance.reports")],
];

export const audiencesOf = (viewer: AccessSubject) => AUDIENCE_RULES.filter(([, rule]) => rule(viewer)).map(([name]) => name);

type Guidance = Partial<Record<Audience, string>>;

const BY_CATEGORY: Record<string, Guidance> = {
  "Cold food": { KITCHEN: "Check the food is properly hot before it leaves the pass.", FLOOR: "Serve hot dishes at once and check they are hot enough.", DELIVERY: "Pack hot food last, in insulated packaging." },
  "Food temperature": { KITCHEN: "Check the food is properly hot before it leaves the pass.", DELIVERY: "Pack hot food last, in insulated packaging." },
  "Allergy-related concern": { KITCHEN: "Confirm allergy instructions with the waiter before cooking.", FLOOR: "Ask about allergies and confirm them with the kitchen." },
  "Incorrect customization": { KITCHEN: "Read the customization notes twice before plating.", FLOOR: "Repeat the order back, including customizations." },
  "Missing item": { KITCHEN: "Pack every sauce, side and chosen add-on with its dish.", FLOOR: "Check every item, sauce and add-on against the order before serving.", DELIVERY: "Tick off every item, sauce and chosen add-on before sealing the bag." },
  "Missing delivery items": { KITCHEN: "Pack every sauce, side and chosen add-on with its dish.", DELIVERY: "Tick off every item, sauce and chosen add-on before sealing the bag." },
  "Damaged packaging": { DELIVERY: "Use strong, sealed packaging and check it before dispatch.", KITCHEN: "Pack each dish separately and seal it." },
};

const BY_GROUP: Record<string, Guidance> = {
  "Food Quality": { KITCHEN: "Give this order an extra quality check before it leaves.", FLOOR: "Check the food looks right, then ask how it is after a few minutes." },
  Service: { FLOOR: "Greet promptly and check in regularly.", RECEPTION: "Greet promptly and avoid any wait." },
  "Order Issues": { KITCHEN: "Match every item and option to the ticket.", FLOOR: "Check every item against the order before serving.", DELIVERY: "Check every item against the order before dispatch." },
  "Payment & Billing": { BILLING: "Go through the bill line by line before taking payment.", FLOOR: "Check the bill is right before presenting it." },
  Delivery: { DELIVERY: "Check items and packaging, and call if there is any delay.", KITCHEN: "Pack each dish separately and seal it." },
  Environment: { FLOOR: "Offer a clean, comfortable table and check on it.", RECEPTION: "Offer a clean, comfortable table." },
  Bookings: { RECEPTION: "Have the table ready early and greet the guest by the booking name.", FLOOR: "Have the table ready early." },
};

/** For teams that meet the guest although the earlier problem was not theirs. */
const GENERAL: Guidance = {
  FLOOR: "Greet promptly and check that everything is right.",
  RECEPTION: "Welcome the guest personally, have the table ready on time and tell the manager when they arrive.",
  DELIVERY: "Check items and packaging, and call if there is any delay.",
};

/** Who hears nothing because the owner switched that channel off. */
export function silenced(settings: ComplaintSettings): Audience[] {
  return [
    ...(settings.kitchenInstructionsEnabled ? [] : (["KITCHEN"] as const)),
    ...(settings.deliveryInstructionsEnabled ? [] : (["DELIVERY"] as const)),
    ...(settings.bookingAlertsEnabled ? [] : (["RECEPTION"] as const)),
    ...(settings.posAlertsEnabled ? [] : (["BILLING"] as const)),
  ];
}

/** Practical steps only: no complaint text, notes or history. */
export function instructionsFor(active: Pick<AttentionComplaint, "category" | "categoryGroup">[], audiences: Audience[]): string[] {
  if (!active.length) return [];
  const specific = new Map(audiences.map((audience) => [
    audience, active.flatMap((c) => BY_CATEGORY[c.category]?.[audience] ?? BY_GROUP[c.categoryGroup]?.[audience] ?? []),
  ]));
  const general = audiences.flatMap((audience) => (specific.get(audience)!.length ? [] : (GENERAL[audience] ?? [])));
  return [...new Set([...[...specific.values()].flat(), ...general])];
}

export const DISPATCH_CHECKLIST = ["All items match the order", "Packaging is sealed and undamaged", "Hot and cold food packed apart", "Customer's instructions attached"];
