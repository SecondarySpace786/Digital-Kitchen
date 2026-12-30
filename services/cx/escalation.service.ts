import "server-only";
import { CLOSED_COMPLAINTS } from "@/lib/cx/complaints";
import { escalationLevel, isOverdue, type EscalationLevel } from "@/lib/cx/complaint-settings";
import { prisma } from "@/lib/prisma";
import { raiseAlerts, type NewAlert } from "./alert.service";
import { runQueuedScreenings } from "./review-complaint.service";
import { cxReady } from "./ready";
import { readExperience } from "./settings.service";

const LEVELS: EscalationLevel[] = ["NONE", "SUPERVISOR", "MANAGER", "OWNER"];
const href = (id: string) => `/dashboard/customers/complaints?open=${id}`;

/**
 * Raises whatever is due now. Every alert has a fixed key, so running this
 * twice, from several servers or after a restart never repeats one.
 */
export async function runEscalations(restaurantId: string, now = new Date()) {
  if (!(await cxReady())) return 0;
  const { complaints: settings } = await readExperience(restaurantId);
  if (!settings.enabled) return 0;

  const [complaints, followUps, bookings] = await Promise.all([
    prisma.complaint.findMany({ where: { restaurantId, status: { notIn: CLOSED_COMPLAINTS }, archivedAt: null, onHold: false } }),
    !settings.followUpRemindersEnabled ? [] : prisma.complaintFollowUp.findMany({ where: { restaurantId, completedAt: null, dueAt: { lte: now } }, include: { complaint: { select: { reference: true, title: true } } } }),
    settings.recognitionEnabled && settings.bookingAlertsEnabled
      ? prisma.tableBooking.findMany({
          where: { restaurantId, type: "RESERVATION", status: { in: ["WAITING", "CONFIRMED"] }, reservedFor: { gt: now, lte: new Date(now.getTime() + 60 * 60_000) } },
          select: { id: true, guestName: true },
        })
      : [],
  ]);

  const alerts: NewAlert[] = [];
  for (const complaint of complaints) {
    const level = escalationLevel(complaint, settings, now);
    const round = (complaint.reopenedAt ?? complaint.createdAt).getTime();
    const base = { href: href(complaint.id), complaintId: complaint.id, message: `${complaint.reference}: ${complaint.title}` };
    if (LEVELS.indexOf(level) > LEVELS.indexOf(complaint.escalation as EscalationLevel)) {
      await prisma.complaint.updateMany({ where: { id: complaint.id, escalation: complaint.escalation }, data: { escalation: level } });
      alerts.push({
        ...base, key: `escalation:${complaint.id}:${level}:${round}`, severity: level === "SUPERVISOR" ? "warning" : "urgent",
        audience: level === "OWNER" ? ["OWNER", "MANAGEMENT"] : ["MANAGEMENT"],
        title: complaint.priority === "CRITICAL" ? "Critical complaint has no response" : `Complaint still waiting (${level.toLowerCase()} level)`,
      });
    }
    if (isOverdue(complaint, now)) {
      alerts.push({ ...base, key: `overdue:${complaint.id}:${complaint.dueAt!.getTime()}`, audience: ["MANAGEMENT"], severity: "urgent", title: "Complaint is overdue" });
    }
  }
  for (const followUp of followUps) {
    const alert = {
      href: href(followUp.complaintId), complaintId: followUp.complaintId, title: "Follow-up is due",
      message: `${followUp.complaint.reference}: ${followUp.complaint.title}`,
    };
    alerts.push({ ...alert, key: `followup:${followUp.id}`, audience: ["MANAGEMENT"] });
    if (followUp.assignedToId) {
      alerts.push({ ...alert, key: `followup:${followUp.id}:assignee`, userId: followUp.assignedToId, audience: ["FLOOR", "KITCHEN", "DELIVERY", "BILLING", "RECEPTION"] });
    }
  }
  if (bookings.length) {
    const known = await prisma.customerRecognition.findMany({
      where: { restaurantId, bookingId: { in: bookings.map((b) => b.id) }, confidence: "CONFIRMED" },
      select: { id: true, bookingId: true },
    });
    const flagged = await prisma.staffAlert.findMany({ where: { restaurantId, contextId: { in: known.map((k) => k.id) } }, select: { contextId: true }, distinct: ["contextId"] });
    for (const { id, bookingId } of known.filter((k) => flagged.some((f) => f.contextId === k.id))) {
      alerts.push({
        key: `arrival:${bookingId}`, audience: ["RECEPTION"], contextId: id, href: "/dashboard/bookings", title: "Arriving within the hour",
        message: `${bookings.find((b) => b.id === bookingId)!.guestName}: have the table ready early.`,
      });
    }
  }
  return raiseAlerts(restaurantId, alerts);
}

const lastRun = new Map<string, number>();

/** Keeps escalations moving while staff have the app open, at most once a minute per server. */
export async function runEscalationsSoon(restaurantId: string) {
  if (Date.now() - (lastRun.get(restaurantId) ?? 0) < 60_000) return;
  lastRun.set(restaurantId, Date.now());
  await runQueuedScreenings(restaurantId).then(() => runEscalations(restaurantId)).catch((error: unknown) => console.error("[ESCALATION_ERROR]", error instanceof Error ? error.name : "unknown"));
}

export async function runAllEscalations() {
  if (!(await cxReady())) return { restaurants: 0, raised: 0, failed: 0 };
  const restaurants = await prisma.restaurant.findMany({ where: { isActive: true }, select: { id: true } });
  let raised = 0;
  let failed = 0;
  for (const { id } of restaurants) {
    try {
      await runQueuedScreenings(id);
      raised += await runEscalations(id);
    } catch {
      failed++;
    }
  }
  return { restaurants: restaurants.length, raised, failed };
}
