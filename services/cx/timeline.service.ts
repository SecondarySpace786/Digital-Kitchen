import "server-only";
import { can } from "@/lib/access";
import { complaintStatusLabel, isOpenComplaint, recoveryAction } from "@/lib/cx/complaints";
import { customerCode } from "@/lib/cx/customer-code";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { parseStructuredReviewComment } from "@/lib/review-comment";
import type { Viewer } from "./complaint.service";
import { attentionForCustomers } from "./recognition.service";
import { readExperience } from "./settings.service";

/** One customer's history in date order. Complaint details need permission to view complaints. */
export async function customerTimeline(viewer: Viewer, customerId: string) {
  const { restaurantId } = viewer;
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, restaurantId },
    select: { id: true, name: true, phone: true, email: true, totalVisits: true, loyaltyPoints: true, createdAt: true },
  });
  if (!customer) throw new NotFoundError("Customer not found.");
  const full = can(viewer, "complaints.view");
  const mine = { restaurantId, customerId };
  const recent = { orderBy: { createdAt: "desc" as const }, take: 50 };
  const [{ complaints: settings }, preference, orders, reviews, complaints, visits] = await Promise.all([
    readExperience(restaurantId),
    prisma.customerPreference.findUnique({ where: { customerId } }),
    prisma.order.findMany({ where: mine, ...recent, select: { id: true, orderNumber: true, orderType: true, status: true, totalAmount: true, createdAt: true } }),
    prisma.review.findMany({ where: mine, ...recent, select: { id: true, rating: true, comment: true, createdAt: true } }),
    full
      ? prisma.complaint.findMany({ where: mine, ...recent, select: { id: true, reference: true, title: true, status: true, priority: true, detectedBy: true, reviewId: true, createdAt: true, events: { where: { kind: { in: ["CREATED", "STATUS", "ASSIGNED", "RESPONSE", "FOLLOW_UP", "ACTIVATED"] } }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true, message: true, data: true, actorName: true, createdAt: true } }, recoveries: { where: { status: { in: ["APPROVED", "COMPLETED"] } }, select: { id: true, type: true, value: true, createdAt: true } } } })
      : [],
    full ? prisma.customerRecognition.findMany({ where: { ...mine, confidence: "CONFIRMED" }, ...recent, select: { id: true, channel: true, createdAt: true } }) : [],
  ]);
  const states = full ? await attentionForCustomers(restaurantId, [customerId], settings) : null;
  const events = [
    ...orders.map((o) => ({ id: o.id, kind: "ORDER", at: o.createdAt, title: `Order ${o.orderNumber}`, detail: `${o.orderType} · ${o.status}`, amount: Number(o.totalAmount) })),
    ...reviews.map((r) => ({ id: r.id, kind: "REVIEW", at: r.createdAt, title: `Rated ${r.rating} of 5`, detail: parseStructuredReviewComment(r.comment).writtenComment ?? "", amount: null })),
    ...complaints.flatMap((c) => c.events.map((e) => ({
      id: e.id, kind: "COMPLAINT", at: e.createdAt, complaintId: c.id, amount: null,
      title: e.kind === "CREATED" ? `${c.reviewId ? "Complaint registered from a review" : "Complaint recorded"}: ${c.title}` : e.message,
      detail: `${c.reference} · ${complaintStatusLabel(c.status)} · ${e.actorName}`,
    }))),
    ...complaints.flatMap((c) => c.recoveries.map((r) => ({ id: r.id, kind: "RECOVERY", at: r.createdAt, title: recoveryAction(r.type)?.label ?? r.type, detail: c.reference, amount: Number(r.value) }))),
    ...visits.map((v) => ({ id: v.id, kind: "RETURNED", at: v.createdAt, title: "Recognised as returning", detail: v.channel.toLowerCase().replaceAll("_", " "), amount: null })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  return {
    customer: { ...customer, code: customerCode(customer.id) },
    openComplaints: complaints.filter((c) => isOpenComplaint(c.status)).map(({ id, reference, title, status }) => ({ id, reference, title, status })),
    state: states?.get(customerId)?.state ?? null,
    preference: preference && { language: preference.language, allergies: preference.allergies, diets: preference.diets },
    events: events.slice(0, 100),
  };
}
