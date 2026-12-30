import { z } from "zod";
import { COMPLAINT_PRIORITIES, isOpenComplaint, type ComplaintPriority } from "@/lib/cx/complaints";

const minutes = (max: number) => z.number().int().min(1).max(max);
const hours = z.number().int().min(1).max(720);

export const complaintSettingsSchema = z.object({
  enabled: z.boolean(),
  recognitionEnabled: z.boolean(),
  staffAlertsEnabled: z.boolean(),
  kitchenInstructionsEnabled: z.boolean(),
  deliveryInstructionsEnabled: z.boolean(),
  bookingAlertsEnabled: z.boolean(),
  posAlertsEnabled: z.boolean(),
  /** Tells managers and owners when a returning customer needs care. Team instructions have their own switches. */
  returningAlertsEnabled: z.boolean(),
  detectFromReviews: z.boolean(),
  /** Off: detected complaints wait in the review queue for a manager. */
  createFromReviews: z.boolean(),
  /** Reviews with this many stars or fewer always count as complaints. 0 turns the rule off. */
  lowRatingThreshold: z.number().int().min(0).max(3),
  analyseReviewText: z.boolean(),
  /** Sends review text, without personal details, to Google Gemini. */
  geminiAssist: z.boolean(),
  localDetection: z.boolean(),
  reviewQueueEnabled: z.boolean(),
  followUpRemindersEnabled: z.boolean(),
  escalationEnabled: z.boolean(),
  supervisorMinutes: minutes(240),
  managerMinutes: minutes(480),
  ownerMinutes: minutes(1440),
  defaultPriority: z.enum(COMPLAINT_PRIORITIES as [ComplaintPriority, ...ComplaintPriority[]]),
  /** Hours allowed to resolve a complaint, by priority. */
  resolveHours: z.object({ LOW: hours, MEDIUM: hours, HIGH: hours, CRITICAL: hours }),
  followUpDays: z.number().int().min(1).max(90),
  attentionDays: z.number().int().min(1).max(365),
  recurringThreshold: z.number().int().min(2).max(50),
  compensationApprovalLimit: z.number().min(0).max(1_000_000),
  /** Closed complaints are archived, never deleted, after this many months. 0 keeps them listed. */
  archiveAfterMonths: z.number().int().min(0).max(120),
});

export type ComplaintSettings = z.infer<typeof complaintSettingsSchema>;

export const DEFAULT_COMPLAINT_SETTINGS: ComplaintSettings = {
  enabled: true,
  recognitionEnabled: true,
  staffAlertsEnabled: true,
  kitchenInstructionsEnabled: true,
  deliveryInstructionsEnabled: true,
  bookingAlertsEnabled: true,
  posAlertsEnabled: true,
  returningAlertsEnabled: true,
  detectFromReviews: true,
  createFromReviews: true,
  lowRatingThreshold: 2,
  analyseReviewText: true,
  geminiAssist: false,
  localDetection: true,
  reviewQueueEnabled: true,
  followUpRemindersEnabled: true,
  escalationEnabled: true,
  supervisorMinutes: 5,
  managerMinutes: 10,
  ownerMinutes: 20,
  defaultPriority: "MEDIUM",
  resolveHours: { LOW: 72, MEDIUM: 24, HIGH: 8, CRITICAL: 2 },
  followUpDays: 3,
  attentionDays: 90,
  recurringThreshold: 3,
  compensationApprovalLimit: 1500,
  archiveAfterMonths: 0,
};

export const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Keeps every valid saved value and falls back to the default for the rest. */
export function parseComplaintSettings(alertThresholds: unknown): ComplaintSettings {
  const saved = asRecord(asRecord(alertThresholds).complaintRecovery);
  const shape = complaintSettingsSchema.shape;
  const valid = Object.entries(shape).flatMap(([key, schema]) => {
    const result = schema.safeParse(saved[key]);
    return result.success ? [[key, result.data]] : [];
  });
  const merged = { ...DEFAULT_COMPLAINT_SETTINGS, ...Object.fromEntries(valid) };
  // Names used before these settings were reorganised.
  const oldExpiry = shape.attentionDays.safeParse(saved.followUpExpiryDays);
  return saved.attentionDays === undefined && oldExpiry.success ? { ...merged, attentionDays: oldExpiry.data } : merged;
}

export type EscalationLevel = "NONE" | "SUPERVISOR" | "MANAGER" | "OWNER";

export interface EscalationInput {
  status: string;
  priority: string;
  createdAt: Date;
  reopenedAt: Date | null;
  firstResponseAt: Date | null;
}

/** Rises while nobody has responded, and stops once someone does or the complaint ends. */
export function escalationLevel(complaint: EscalationInput, settings: ComplaintSettings, now: Date): EscalationLevel {
  if (!settings.enabled || !settings.escalationEnabled || !isOpenComplaint(complaint.status)) return "NONE";
  const since = complaint.reopenedAt ?? complaint.createdAt;
  if (complaint.firstResponseAt && complaint.firstResponseAt >= since) return "NONE";
  if (complaint.priority === "CRITICAL") return "OWNER";
  const waited = (now.getTime() - since.getTime()) / 60_000;
  if (waited >= settings.ownerMinutes) return "OWNER";
  if (waited >= settings.managerMinutes) return "MANAGER";
  return waited >= settings.supervisorMinutes ? "SUPERVISOR" : "NONE";
}

export const isOverdue = (complaint: { status: string; dueAt: Date | null }, now: Date) =>
  isOpenComplaint(complaint.status) && !!complaint.dueAt && complaint.dueAt < now;
