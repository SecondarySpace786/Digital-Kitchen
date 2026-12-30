import { COMPLAINT_CATEGORY_GROUPS, groupOfCategory, type ComplaintPriority, type ComplaintWorkflowStatus } from "@/lib/cx/complaints";
import { DEFAULT_COMPLAINT_SETTINGS } from "@/lib/cx/complaint-settings";
import { checkReview, type ReviewCheck } from "@/lib/cx/review-check";
import { STAGE_OF_STATUS, STAGE_TIME, kindOfType } from "@/lib/cx/service-requests";
import { money, type GeneratorContext, type World } from "../context";
import type { OrderRef } from "./orders";
import { personName, staffOf } from "./setup";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CATEGORIES = COMPLAINT_CATEGORY_GROUPS.flatMap((g) => g.items);
/** A pixel, so attachments can be opened without shipping a photo. */
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const ISSUES: { category: string; text: string; priority: ComplaintPriority; delivery?: boolean }[] = [
  { category: "Cold food", text: "The food was cold when it reached the table.", priority: "MEDIUM" },
  { category: "Slow service", text: "We waited a long time before anyone took our order.", priority: "MEDIUM" },
  { category: "Missing item", text: "One dish on the bill never came.", priority: "HIGH" },
  { category: "Incorrect bill", text: "The bill had an item we did not order.", priority: "HIGH" },
  { category: "Incorrect taste", text: "Bohat zyada namak tha, kha nahi sake.", priority: "MEDIUM" },
  { category: "Cleanliness", text: "The table was still dirty when we sat down.", priority: "LOW" },
  { category: "Allergy-related concern", text: "Nuts were on the dish although we asked for none.", priority: "CRITICAL" },
  { category: "Late delivery", text: "Delivery took more than an hour.", priority: "MEDIUM", delivery: true },
  { category: "Damaged packaging", text: "The box was open and the sauce had spilled.", priority: "HIGH", delivery: true },
];

type Complaint = World["complaint"][number];

/** Older complaints are finished, recent ones are still being worked on. */
function statusFor(ctx: GeneratorContext, ageDays: number): ComplaintWorkflowStatus {
  if (ageDays > 14) return "CLOSED";
  if (ageDays > 5) return ctx.rng.pick(["CLOSED", "RESOLVED", "RESOLVED"]);
  return ctx.rng.pick(["NEW", "ACKNOWLEDGED", "ASSIGNED", "UNDER_INVESTIGATION", "IN_PROGRESS", "AWAITING_CUSTOMER", "RESOLVED"]);
}

const finished = (status?: string) => status === "CLOSED" || status === "RESOLVED";

function addComplaint(ctx: GeneratorContext, order: OrderRef, fields: Pick<Complaint, "title" | "category" | "priority" | "description" | "source" | "createdAt"> & Partial<Complaint>): Complaint {
  const { world, rng, now, restaurantId } = ctx;
  const createdAt = fields.createdAt as Date;
  const status = fields.status ?? statusFor(ctx, (now.getTime() - createdAt.getTime()) / DAY);
  const manager = staffOf(ctx, "MANAGER", "OWNER")[0];
  const waiter = staffOf(ctx, "WAITER", "OWNER")[0];
  const at = (hours: number) => new Date(Math.min(createdAt.getTime() + hours * HOUR, now.getTime()));
  const responded = status !== "NEW";
  const customer = world.customer.find((c) => c.id === order.customerId);
  const row: Complaint = {
    id: ctx.id("complaint"), restaurantId, reference: `CMP-${createdAt.getUTCFullYear()}-D${String(world.complaint.length + 1).padStart(5, "0")}`,
    categoryGroup: groupOfCategory(fields.category), status,
    customerId: order.customerId, identityVerified: !!order.customerId, contactName: customer?.name ?? order.customerName,
    contactPhone: customer?.phone ?? null, contactEmail: customer?.email ?? null,
    orderId: order.id, tableId: order.tableId, sessionId: world.order.find((o) => o.id === order.id)?.diningSessionId ?? null,
    zone: world.table.find((t) => t.id === order.tableId)?.zone ?? null,
    deliveryId: world.delivery.find((d) => d.orderId === order.id)?.id ?? null,
    waiterId: waiter?.id ?? null, managerId: manager?.id ?? null, assignedToId: ["NEW", "ACKNOWLEDGED"].includes(status) ? null : (waiter?.id ?? null),
    dueAt: new Date(createdAt.getTime() + DEFAULT_COMPLAINT_SETTINGS.resolveHours[fields.priority as ComplaintPriority] * HOUR),
    firstResponseAt: responded ? at(0.1) : null, resolvedAt: finished(status) ? at(20) : null, closedAt: status === "CLOSED" ? at(90) : null,
    satisfaction: status === "CLOSED" ? rng.pick(["SATISFIED", "SATISFIED", "PARTIALLY_SATISFIED"]) : null,
    publicResponse: finished(status) ? "We are sorry. We have spoken to the team and put this right." : null,
    ...fields,
  };
  world.complaint.push(row);
  const event = (kind: string, message: string, createdAtEvent: Date, data?: object) =>
    world.complaintEvent.push({ id: ctx.id("complaintevent"), restaurantId, complaintId: row.id!, kind, message, data, actorId: manager?.id ?? null, actorName: manager?.name ?? "Demo Manager", createdAt: createdAtEvent });
  event("CREATED", "Complaint recorded", createdAt);
  if (responded) event("STATUS", `Status changed to ${status.toLowerCase().replaceAll("_", " ")}`, row.resolvedAt as Date ?? at(0.1), { from: "NEW", to: status });
  if (responded) event("NOTE", "Checked the order with the team on shift.", at(0.5));
  if (finished(status)) {
    const done = status === "CLOSED";
    world.complaintFollowUp.push({
      id: ctx.id("followup"), restaurantId, complaintId: row.id!, dueAt: new Date((row.resolvedAt as Date).getTime() + 3 * DAY), assignedToId: manager?.id ?? null,
      completedAt: done ? (row.closedAt as Date) : null, completedBy: done ? (manager?.name ?? null) : null, outcome: done ? (row.satisfaction as string) : null, createdAt: row.resolvedAt as Date,
    });
  }
  return row;
}

function screenReviews(ctx: GeneratorContext, orders: Map<string, OrderRef>) {
  const { world, restaurantId } = ctx;
  for (const review of world.review) {
    const text = String(review.comment ?? "");
    const check: ReviewCheck = checkReview({ rating: review.rating, text }, { lowRating: DEFAULT_COMPLAINT_SETTINGS.lowRatingThreshold, readText: true, categories: CATEGORIES });
    const order = orders.get(review.orderId ?? "");
    const isComplaint = check.verdict === "COMPLAINT" && !!order;
    world.reviewScreening.push({
      id: ctx.id("screening"), restaurantId, reviewId: review.id!, status: isComplaint ? "REGISTERED" : check.verdict === "UNSURE" ? "NEEDS_REVIEW" : "NORMAL",
      method: check.method, confidence: check.confidence, categories: check.categories, title: check.title, summary: check.summary, priority: check.priority, dishName: check.dish,
      createdAt: review.createdAt, updatedAt: review.createdAt,
    });
    if (!isComplaint) continue;
    addComplaint(ctx, order, {
      title: check.title, category: check.categories[0], alsoCategories: check.categories.slice(1), priority: check.priority, description: text || `Rated ${review.rating} of 5 without a written comment.`,
      source: "GUEST_REVIEW", createdAt: review.createdAt as Date, reviewId: review.id, reviewRating: review.rating, detectedBy: check.method,
    });
  }
}

function directComplaints(ctx: GeneratorContext, orders: OrderRef[]) {
  const { world, rng, now } = ctx;
  const done = orders.filter((o) => o.status === "COMPLETED" && o.customerId);
  const dishOf = (order: OrderRef) => {
    const line = order.lines.find((l) => l.menuItemId);
    const dish = world.menuItem.find((d) => d.id === line?.menuItemId);
    return dish ? { menuItemId: dish.id, dishName: dish.name, stationId: dish.kitchenStationId ?? null } : {};
  };
  const add = (order: OrderRef, issue: (typeof ISSUES)[number], extra: Partial<Complaint> = {}) =>
    addComplaint(ctx, order, {
      title: issue.category, category: issue.category, priority: issue.priority, description: issue.text, source: issue.delivery ? "DELIVERY" : rng.pick(["IN_PERSON", "PHONE", "QR_FORM", "WHATSAPP"]),
      createdAt: new Date(Math.min(order.createdAt.getTime() + HOUR, now.getTime() - 60_000)),
      ...(groupOfCategory(issue.category) === "Food Quality" || issue.category === "Missing item" ? dishOf(order) : {}), ...extra,
    });

  const dineIn = done.filter((o) => o.orderType === "DINE_IN");
  const byCourier = done.filter((o) => o.orderType === "DELIVERY");
  for (let i = 0; i < Math.max(12, Math.floor(ctx.counts.customers / 12)); i++) {
    const issue = ISSUES[i % ISSUES.length];
    const pool = issue.delivery ? byCourier : dineIn;
    if (pool.length) add(rng.pick(pool), issue);
  }
  // Recent and still open, so every dashboard card and warning has something to show.
  for (const [i, order] of dineIn.slice(-3).entries()) {
    const createdAt = new Date(now.getTime() - [2, 30, 50][i] * HOUR);
    add(order, ISSUES[[6, 0, 2][i]], { createdAt, status: (["NEW", "IN_PROGRESS", "ASSIGNED"] as const)[i] });
  }

  // The same dish, several times this month.
  const favourite = dineIn.flatMap((o) => o.lines.map((l) => l.menuItemId)).find(Boolean);
  const withDish = dineIn.filter((o) => o.lines.some((l) => l.menuItemId === favourite)).slice(-4);
  const dish = world.menuItem.find((d) => d.id === favourite);
  withDish.forEach((order, i) => add(order, ISSUES[0], { createdAt: new Date(now.getTime() - (i + 1) * 2 * DAY), menuItemId: dish!.id, dishName: dish!.name, stationId: dish!.kitchenStationId ?? null }));
}

function recoveries(ctx: GeneratorContext) {
  const { world, restaurantId, now } = ctx;
  const [manager, waiter] = [staffOf(ctx, "MANAGER", "OWNER")[0], staffOf(ctx, "WAITER", "OWNER")[0]];
  const add = (complaint: Complaint, type: string, status: string, value: number, extra: Partial<World["serviceRecovery"][number]> = {}) => {
    const id = ctx.id("recovery");
    const createdAt = new Date(Math.min((complaint.createdAt as Date).getTime() + 2 * HOUR, now.getTime()));
    const reviewed = status === "PENDING" ? {} : { reviewedByName: manager?.name ?? null, reviewedAt: createdAt };
    world.serviceRecovery.push({
      id, restaurantId, complaintId: complaint.id!, customerId: complaint.customerId, type, reason: `Apology for: ${complaint.title}`, status, value, orderId: complaint.orderId,
      requestedById: waiter?.id ?? null, requestedByName: waiter?.name ?? "Demo Waiter", createdAt, completedAt: status === "COMPLETED" ? createdAt : null, ...reviewed, ...extra,
    });
    world.complaintEvent.push({ id: ctx.id("complaintevent"), restaurantId, complaintId: complaint.id!, kind: "RECOVERY", message: `${type.toLowerCase().replaceAll("_", " ")}: ${status.toLowerCase()}`, data: { recoveryId: id, value }, actorId: waiter?.id ?? null, actorName: waiter?.name ?? "Demo Waiter", createdAt });
    return { id, createdAt };
  };
  const closed = world.complaint.filter((c) => finished(c.status));
  const open = world.complaint.filter((c) => !finished(c.status));
  closed.slice(0, 4).forEach((c) => add(c, "APOLOGY", "COMPLETED", 0));
  const refundable = closed.slice(4).flatMap((c) => {
    const payment = world.payment.find((p) => p.orderId === c.orderId && p.status === "SUCCEEDED" && p.method !== "CASH" && Number(p.amount) >= 200);
    return payment && !world.payment.some((p) => p.orderId === c.orderId && p.status === "REFUNDED") ? [{ c, payment }] : [];
  });
  for (const { c, payment } of refundable.filter(({ c }, i, all) => all.findIndex((x) => x.c.orderId === c.orderId) === i).slice(0, 3)) {
    const amount = money(Math.floor(Number(payment.amount) * 0.25));
    const { id, createdAt } = add(c, "PARTIAL_REFUND", "COMPLETED", amount, { paymentId: payment.id });
    world.paymentRefund.push({ id: ctx.id("refund"), restaurantId, paymentId: payment.id!, orderId: payment.orderId, recoveryId: id, amount, reason: `Apology for: ${c.title}`, createdBy: manager?.name ?? null, createdAt });
  }
  const dessert = world.menuItem.find((d) => Number(d.basePrice) < 600) ?? world.menuItem[0];
  if (open[0] && dessert) add(open[0], "COMPLIMENTARY_DESSERT", "PENDING", Number(dessert.basePrice), { menuItemId: dessert.id });
  if (open[1]) add(open[1], "MANAGER_MEETING", "PENDING", 0);
  if (closed[4]) add(closed[4], "FIXED_DISCOUNT", "REJECTED", 500, { reviewNote: "Already refunded" });
}

/** Finished visits where three people shared a table, and who ordered what. */
function groups(ctx: GeneratorContext, orders: OrderRef[]) {
  const { world, restaurantId } = ctx;
  const shared = orders.filter((o) => o.tableId && o.lines.length >= 3 && o.status !== "CANCELLED");
  for (const order of [...shared.filter((o) => o.status === "COMPLETED").slice(-6), ...shared.filter((o) => o.status !== "COMPLETED").slice(0, 2)]) {
    const session = world.diningSession.find((s) => s.id === world.order.find((o) => o.id === order.id)!.diningSessionId)!;
    const names = new Set<string>();
    while (names.size < 3) names.add(personName(ctx));
    const people = [...names].map((name, i) => {
      const person = { id: ctx.id("participant"), restaurantId, sessionId: session.id!, tableId: order.tableId!, name, isOrganizer: i === 0, status: "ACTIVE", customerId: i === 0 ? order.customerId : null, joinedAt: new Date(order.createdAt.getTime() + i * 1000) };
      world.guestParticipant.push(person);
      return person;
    });
    order.lines.forEach((line, i) => {
      const forAll = i === order.lines.length - 1;
      world.orderItemShare.push({ id: ctx.id("itemshare"), restaurantId, orderId: order.id, orderItemId: line.id, participantId: people[i % 3].id, isShared: forAll, sharedWith: forAll ? people.map((p) => p.id) : [] });
    });
  }
  for (const payment of world.payment.filter((p) => p.splitLabel?.startsWith("Guest "))) {
    world.paymentShare.push({ id: ctx.id("paymentshare"), restaurantId, orderId: payment.orderId, paymentId: payment.id!, mode: "EQUAL", ways: 2, itemAmounts: [], createdAt: payment.createdAt });
  }
}

function preferences(ctx: GeneratorContext) {
  const { world, rng, restaurantId } = ctx;
  for (const customer of world.customer.slice(0, Math.ceil(world.customer.length / 4))) {
    world.customerPreference.push({
      id: ctx.id("preference"), restaurantId, customerId: customer.id!, language: rng.pick(["en", "roman", "ur"]), allergies: rng.chance(0.4) ? [rng.pick(["Nuts", "Dairy", "Gluten", "Seafood"])] : [],
      diets: [], favourites: rng.pickMany(world.menuItem, 3).map((d) => d.id!),
    });
  }
}

function requestDetails(ctx: GeneratorContext) {
  for (const request of ctx.world.serviceRequest) {
    const stage = STAGE_OF_STATUS[request.status ?? "OPEN"];
    const time = STAGE_TIME[stage as keyof typeof STAGE_TIME];
    ctx.world.serviceRequestDetail.push({
      id: ctx.id("requestdetail"), restaurantId: ctx.restaurantId, tableId: request.tableId, serviceRequestId: request.id!, kind: kindOfType(request.type!), stage, createdAt: request.createdAt,
      ...(time ? { [time]: request.resolvedAt ?? request.createdAt } : {}),
    });
  }
}

/** Everything about how guests were looked after, tied to the orders and visits that already exist. */
export function care(ctx: GeneratorContext) {
  const orders = (ctx.shared.orders ?? []) as OrderRef[];
  screenReviews(ctx, new Map(orders.map((o) => [o.id, o])));
  directComplaints(ctx, orders);
  const first = ctx.world.complaint[0];
  if (first) ctx.world.complaintAttachment.push({ id: ctx.id("attachment"), restaurantId: ctx.restaurantId, complaintId: first.id!, fileName: "photo.png", mime: "image/png", size: 70, content: Buffer.from(PIXEL, "base64"), uploadedBy: "Demo Manager", createdAt: first.createdAt });
  recoveries(ctx);
  groups(ctx, orders);
  preferences(ctx);
  requestDetails(ctx);
}
