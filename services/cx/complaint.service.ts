import "server-only";
import { randomInt } from "node:crypto";
import { Prisma, type Complaint } from "@prisma/client";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import {
  canMoveComplaint, CLOSED_COMPLAINTS, COMPLAINT_CATEGORY_GROUPS, COMPLAINT_PRIORITIES, COMPLAINT_SOURCES,
  COMPLAINT_WORKFLOW_STATUSES, FOLLOW_UP_OUTCOMES, groupOfCategory, isOpenComplaint, LEGACY_COMPLAINT_PREFIX, parseComplaintPayload,
} from "@/lib/cx/complaints";
import type { ComplaintSettings } from "@/lib/cx/complaint-settings";
import { customerCode } from "@/lib/cx/customer-code";
import { matchCustomer, normalizeEmail, normalizePhone } from "@/lib/cx/recognition";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { staffOf } from "@/services/organization/access.service";
import { parseStructuredReviewComment } from "@/lib/review-comment";
import type { TenantSession } from "@/types";
import { endAlerts, raiseAlerts } from "./alert.service";
import { endReturningAlerts, findKnownCustomers } from "./recognition.service";
import { readExperience } from "./settings.service";

type Db = Prisma.TransactionClient;
export type Viewer = TenantSession & { restaurantId: string };
type Actor = { id: string | null; name: string };

const TX = { timeout: 20_000, maxWait: 10_000 };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const text = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(60);
const oneOf = (values: string[]) => z.string().refine((v) => values.includes(v), "Choose one of the listed values.");

const details = {
  title: text(140).min(3, "Give the complaint a title."),
  category: text(80).min(1, "Choose a category."),
  priority: oneOf(COMPLAINT_PRIORITIES),
  description: text(4000).min(3, "Describe what happened."),
  contactName: text(80).nullish(),
  contactPhone: text(30).nullish(),
  contactEmail: z.union([z.literal(""), z.string().trim().email("Enter a valid email address.")]).nullish(),
  dishName: text(120).nullish(),
};

export const createComplaintSchema = z.object({
  ...details,
  priority: details.priority.optional(),
  source: oneOf(COMPLAINT_SOURCES).default("IN_PERSON"),
  customerId: id.nullish(),
  orderNumber: text(40).nullish(),
  tableId: id.nullish(),
  bookingId: id.nullish(),
  menuItemId: id.nullish(),
  assignedToId: id.nullish(),
  internalNote: text(2000).nullish(),
  /** What the customer quoted when no matching order exists. */
  orderReference: text(60).nullish(),
  followUpAt: z.coerce.date().nullish(),
});

const changes = z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), ...z.object(details).partial().shape }),
  z.object({ action: z.literal("assign"), assignedToId: id.nullable().optional(), managerId: id.nullable().optional() }),
  z.object({ action: z.literal("status"), status: oneOf(COMPLAINT_WORKFLOW_STATUSES), note: text(1000).optional() }),
  z.object({ action: z.literal("note"), message: text(2000).min(1, "Write a note.") }),
  z.object({ action: z.literal("respond"), message: text(2000).min(1, "Write a reply.") }),
  z.object({ action: z.literal("linkCustomer"), customerId: id }),
  z.object({ action: z.literal("activate") }),
  z.object({ action: z.literal("archive"), archived: z.boolean() }),
  z.object({ action: z.literal("followUp"), dueAt: z.coerce.date(), assignedToId: id.nullish(), note: text(500).optional() }),
  z.object({ action: z.literal("completeFollowUp"), followUpId: id, outcome: oneOf(FOLLOW_UP_OUTCOMES.map((o) => o.value)), note: text(1000).optional() }),
]);
export const changeComplaintSchema = z.intersection(z.object({ version: z.number().int().positive() }), changes);
type Change = z.infer<typeof changeComplaintSchema>;

export const listComplaintsSchema = z.object({
  search: text(80).default(""),
  status: text(40).default(""),
  priority: text(20).default(""),
  category: text(80).default(""),
  source: text(40).default(""),
  assignedToId: text(60).default(""),
  customerId: text(60).default(""),
  view: z.enum(["", "open", "overdue", "followUps", "recovery", "archived", "imported"]).default(""),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
});
export type ComplaintFilters = z.infer<typeof listComplaintsSchema>;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newReference = () => `CMP-${new Date().getFullYear()}-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

export const logEvent = (tx: Db, complaint: { id: string; restaurantId: string }, actor: Actor, kind: string, message: string, data?: Prisma.InputJsonValue) =>
  tx.complaintEvent.create({ data: { restaurantId: complaint.restaurantId, complaintId: complaint.id, kind, message, data, actorId: actor.id, actorName: actor.name } });

/** Everyone who records complaints sees their own; only viewers of all complaints see the rest. */
const visibleTo = (viewer: Viewer): Prisma.ComplaintWhereInput => ({
  restaurantId: viewer.restaurantId,
  ...(can(viewer, "complaints.view")
    ? {}
    : { OR: [{ createdById: viewer.userId }, { assignedToId: viewer.userId }, { followUps: { some: { assignedToId: viewer.userId, completedAt: null } } }] }),
});

async function findVisible(viewer: Viewer, complaintId: string) {
  const complaint = await prisma.complaint.findFirst({ where: { ...visibleTo(viewer), id: complaintId } });
  if (!complaint) throw new NotFoundError("Complaint not found.");
  return complaint;
}

const dueDate = (settings: ComplaintSettings, priority: string, from: Date) =>
  new Date(from.getTime() + settings.resolveHours[priority as keyof ComplaintSettings["resolveHours"]] * HOUR);

type NewComplaint = Omit<Prisma.ComplaintUncheckedCreateInput, "reference" | "categoryGroup" | "restaurantId" | "dueAt" | "priority"> & { priority?: string };

export async function categoriesOf(restaurantId: string, db: Db = prisma) {
  const own = await db.complaintCategory.findMany({ where: { restaurantId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const hidden = new Set(own.filter((c) => !c.isActive).map((c) => c.name));
  const groups = new Map(COMPLAINT_CATEGORY_GROUPS.map((g) => [g.group, g.items.filter((name) => !hidden.has(name))]));
  for (const c of own.filter((row) => row.isActive)) {
    const names = groups.get(c.group) ?? [];
    if (!names.includes(c.name)) groups.set(c.group, [...names, c.name]);
  }
  return [...groups].filter(([, items]) => items.length).map(([group, items]) => ({ group, items }));
}

/** The one way a complaint is stored, whoever sent it. */
export async function openComplaint(restaurantId: string, input: NewComplaint, actor: Actor, internalNote?: string | null) {
  const { complaints: settings } = await readExperience(restaurantId);
  const groups = await categoriesOf(restaurantId);
  const group = groups.find((g) => g.items.includes(input.category))?.group;
  if (!group) throw new AppError("Choose one of the listed categories.", 422, "INVALID_CATEGORY");
  const priority = input.priority ?? settings.defaultPriority;
  const now = new Date();
  // The table's waiter at this moment, because tables change hands later.
  const waiterId = input.waiterId ?? (input.tableId ? (await prisma.table.findUnique({ where: { id: input.tableId }, select: { assignedWaiterId: true } }))?.assignedWaiterId : null);

  const complaint = await prisma.$transaction(async (tx) => {
    const created = await tx.complaint.create({
      data: { createdAt: now, ...input, waiterId, restaurantId, reference: newReference(), categoryGroup: group, priority, dueAt: input.onHold ? null : dueDate(settings, priority, now) },
    });
    await logEvent(tx, created, actor, "CREATED", "Complaint recorded");
    if (internalNote) await logEvent(tx, created, actor, "NOTE", internalNote);
    return created;
  }, TX);

  if (settings.staffAlertsEnabled && !complaint.onHold) {
    await raiseAlerts(restaurantId, [{
      key: `complaint:${complaint.id}:new`, audience: ["OWNER", "MANAGEMENT"], severity: priority === "CRITICAL" ? "urgent" : "warning",
      title: `New complaint · ${complaint.category}`, message: `${complaint.reference}: ${complaint.title}`,
      href: `/dashboard/customers/complaints?open=${complaint.id}`, complaintId: complaint.id,
    }]);
  }
  return complaint;
}

const staffActor = (viewer: Viewer): Actor => ({ id: viewer.userId, name: viewer.name });

async function assertStaff(db: Db, restaurantId: string, ...userIds: (string | null | undefined)[]) {
  const ids = [...new Set(userIds.filter((v): v is string => !!v))];
  if (ids.length && (await db.user.count({ where: { id: { in: ids }, isActive: true, ...(await staffOf(restaurantId, { floor: false })) } })) !== ids.length) {
    throw new NotFoundError("That employee was not found.");
  }
}

/** Fills in what the linked order already tells us. */
async function orderFacts(restaurantId: string, orderNumber: string) {
  const order = await prisma.order.findFirst({
    where: { restaurantId, orderNumber: { equals: orderNumber, mode: "insensitive" } },
    select: { id: true, customerId: true, diningSessionId: true, tableId: true, guestName: true, guestEmail: true, table: { select: { zone: true } }, delivery: { select: { id: true, customerPhone: true } } },
  });
  if (!order) throw new NotFoundError(`Order ${orderNumber} was not found.`);
  const facts = {
    orderId: order.id, customerId: order.customerId, sessionId: order.diningSessionId, tableId: order.tableId,
    zone: order.table?.zone ?? null, deliveryId: order.delivery?.id ?? null,
  };
  return { facts, contact: { name: order.guestName, phone: order.delivery?.customerPhone ?? null, email: order.guestEmail } };
}

export async function dishFacts(restaurantId: string, menuItemId: string) {
  const dish = await prisma.menuItem.findFirst({ where: { id: menuItemId, restaurantId }, select: { id: true, name: true, kitchenStationId: true } });
  if (!dish) throw new NotFoundError("That dish was not found.");
  return { menuItemId: dish.id, dishName: dish.name, stationId: dish.kitchenStationId };
}

export async function createComplaint(viewer: Viewer, input: z.infer<typeof createComplaintSchema>) {
  const { restaurantId } = viewer;
  await assertStaff(prisma, restaurantId, input.assignedToId);
  const { complaints } = await readExperience(restaurantId);
  if (!complaints.enabled) throw new AppError("Complaints are switched off in Settings.", 409, "COMPLAINTS_DISABLED");
  const order = input.orderNumber ? await orderFacts(restaurantId, input.orderNumber) : null;
  const dish = input.menuItemId ? await dishFacts(restaurantId, input.menuItemId) : null;
  const table = input.tableId
    ? await prisma.table.findFirst({ where: { id: input.tableId, restaurantId }, select: { id: true, zone: true, activeSessionId: true } })
    : null;

  const phone = normalizePhone(input.contactPhone);
  const email = normalizeEmail(input.contactEmail);
  const identity = { customerId: input.customerId ?? order?.facts.customerId, phone, email };
  const known = await findKnownCustomers(restaurantId, identity);
  const match = matchCustomer(identity, known);
  if (input.customerId && match.confidence !== "CONFIRMED") throw new NotFoundError("Customer not found.");
  // Staff took these details in person, so a single match is safe; several stay open for a decision.
  let customerId = match.customerId ?? (match.candidates.length === 1 ? match.candidates[0] : null);
  if (!customerId && !match.candidates.length && (phone || email)) {
    customerId = (await prisma.customer.create({ data: { restaurantId, name: input.contactName || null, phone: phone || null, email: email || null } })).id;
  }
  const person = known.find((c) => c.id === customerId);

  if (order && dish && !(await prisma.orderItem.count({ where: { orderId: order.facts.orderId, menuItemId: dish.menuItemId } }))) {
    throw new AppError("That dish is not on the chosen order.", 422, "DISH_NOT_ON_ORDER");
  }
  if (input.bookingId && !(await prisma.tableBooking.count({ where: { id: input.bookingId, restaurantId } }))) {
    throw new NotFoundError("Booking not found.");
  }
  const note = [input.internalNote, !order && input.orderReference && `Order reference given: ${input.orderReference}`].filter(Boolean).join("\n");
  const complaint = await openComplaint(restaurantId, {
    title: input.title, category: input.category, priority: input.priority, description: input.description, source: input.source,
    contactName: input.contactName || person?.name || order?.contact.name || null, contactPhone: phone || person?.phone || order?.contact.phone || null,
    contactEmail: email || person?.email || order?.contact.email || null,
    ...(table ? { tableId: table.id, zone: table.zone, sessionId: table.activeSessionId } : {}),
    ...(order?.facts ?? {}),
    customerId, identityVerified: !!customerId, bookingId: input.bookingId || null,
    dishName: input.dishName || null, ...(dish ?? {}),
    assignedToId: input.assignedToId || null, createdById: viewer.userId,
  }, staffActor(viewer), note);
  if (input.followUpAt) {
    await prisma.complaintFollowUp.create({ data: { restaurantId, complaintId: complaint.id, dueAt: input.followUpAt, assignedToId: complaint.assignedToId, createdBy: viewer.name } });
  }
  if (complaint.assignedToId) await notifyAssignee(complaint, viewer);
  return complaint;
}

async function notifyAssignee(complaint: Complaint, viewer: Viewer) {
  if (!complaint.assignedToId || complaint.assignedToId === viewer.userId) return;
  await raiseAlerts(complaint.restaurantId, [{
    key: `assigned:${complaint.id}:${complaint.assignedToId}:${complaint.version}`, userId: complaint.assignedToId,
    audience: ["MANAGEMENT", "FLOOR", "KITCHEN", "DELIVERY", "BILLING", "RECEPTION", "FINANCE"],
    title: "A complaint was assigned to you", message: `${complaint.reference}: ${complaint.title}`,
    href: `/dashboard/customers/complaints?open=${complaint.id}`, complaintId: complaint.id,
  }]);
}

const NEEDS_MANAGE = new Set<Change["action"]>(["edit", "assign", "status", "respond", "linkCustomer", "activate", "archive", "followUp"]);
const REOPENING = ["STILL_DISSATISFIED", "FURTHER_INVESTIGATION", "MANAGER_INTERVENTION"];

export async function changeComplaint(viewer: Viewer, complaintId: string, input: Change) {
  if (NEEDS_MANAGE.has(input.action) && !can(viewer, "complaints.manage")) throw new ForbiddenError();
  const found = await findVisible(viewer, complaintId);
  const { restaurantId } = viewer;
  const { complaints: settings } = await readExperience(restaurantId);
  const actor = staffActor(viewer);

  const updated = await prisma.$transaction(async (tx) => {
    // Claims this version, so two people editing at once cannot overwrite each other.
    const claimed = await tx.complaint.updateMany({ where: { id: found.id, version: input.version }, data: { version: { increment: 1 } } });
    if (!claimed.count) throw new ConflictError("Someone else just changed this complaint. Refresh and try again.");
    const current = await tx.complaint.findUniqueOrThrow({ where: { id: found.id } });
    const now = new Date();
    const save = (data: Prisma.ComplaintUncheckedUpdateInput) => tx.complaint.update({ where: { id: current.id }, data });
    const responded = !current.firstResponseAt || (current.reopenedAt && current.firstResponseAt < current.reopenedAt) ? { firstResponseAt: now } : {};

    const move = async (status: string, note?: string) => {
      if (!canMoveComplaint(current.status, status)) {
        throw new ConflictError(`A ${current.status.toLowerCase().replaceAll("_", " ")} complaint cannot become ${status.toLowerCase().replaceAll("_", " ")}.`);
      }
      await logEvent(tx, current, actor, "STATUS", note || `Status changed to ${status.toLowerCase().replaceAll("_", " ")}`, { from: current.status, to: status });
      if (status === "RESOLVED" && !(await tx.complaintFollowUp.count({ where: { complaintId: current.id, completedAt: null } }))) {
        await tx.complaintFollowUp.create({
          data: { restaurantId, complaintId: current.id, dueAt: new Date(now.getTime() + settings.followUpDays * DAY), assignedToId: current.assignedToId, createdBy: actor.name },
        });
      }
      return save({
        status, ...(status === "REOPENED" ? {} : responded),
        ...(status === "RESOLVED" ? { resolvedAt: now, escalation: "NONE" } : {}),
        ...(status === "CLOSED" ? { closedAt: now, resolvedAt: current.resolvedAt ?? now, escalation: "NONE" } : {}),
        ...(status === "REOPENED" ? { reopenedAt: now, resolvedAt: null, closedAt: null, satisfaction: null, archivedAt: null, escalation: "NONE", dueAt: dueDate(settings, current.priority, now) } : {}),
      });
    };

    switch (input.action) {
      case "edit": {
        const fields: Partial<typeof input> = { ...input };
        delete fields.version;
        delete fields.action;
        if (fields.category && fields.category !== current.category) {
          const groups = await categoriesOf(restaurantId, tx);
          if (!groups.some((g) => g.items.includes(fields.category!))) throw new AppError("Choose one of the listed categories.", 422, "INVALID_CATEGORY");
        }
        const group = fields.category && fields.category !== current.category
          ? (await categoriesOf(restaurantId, tx)).find((g) => g.items.includes(fields.category!))!.group
          : undefined;
        const changed = Object.entries(fields).filter(([key, value]) => value !== undefined && value !== current[key as keyof Complaint]).map(([key]) => key);
        await logEvent(tx, current, actor, "EDITED", `Changed ${changed.join(", ") || "nothing"}`, Object.fromEntries(changed.map((k) => [k, { from: current[k as keyof Complaint] as string | null, to: fields[k as keyof typeof fields] ?? null }])));
        return save({
          ...fields, categoryGroup: group,
          contactPhone: fields.contactPhone === undefined ? undefined : normalizePhone(fields.contactPhone) || null,
          contactEmail: fields.contactEmail === undefined ? undefined : normalizeEmail(fields.contactEmail) || null,
          ...(fields.priority && fields.priority !== current.priority ? { dueAt: dueDate(settings, fields.priority, current.reopenedAt ?? current.createdAt) } : {}),
        });
      }
      case "assign": {
        await assertStaff(tx, restaurantId, input.assignedToId, input.managerId);
        const people = await tx.user.findMany({ where: { id: { in: [input.assignedToId, input.managerId].filter((v): v is string => !!v) } }, select: { id: true, name: true } });
        const nameOf = (userId?: string | null) => people.find((p) => p.id === userId)?.name;
        if (input.managerId !== undefined && input.managerId !== current.managerId) {
          await logEvent(tx, current, actor, "ASSIGNED", input.managerId ? `Manager in charge: ${nameOf(input.managerId)}` : "No manager in charge");
        }
        if (input.assignedToId === undefined) return save({ managerId: input.managerId, ...responded });
        await logEvent(tx, current, actor, "ASSIGNED", input.assignedToId ? `Assigned to ${nameOf(input.assignedToId)}` : "Unassigned", { from: current.assignedToId, to: input.assignedToId });
        await tx.complaintFollowUp.updateMany({ where: { complaintId: current.id, completedAt: null, assignedToId: current.assignedToId }, data: { assignedToId: input.assignedToId } });
        return save({
          assignedToId: input.assignedToId, managerId: input.managerId, ...responded,
          ...(input.assignedToId && ["NEW", "ACKNOWLEDGED", "REOPENED"].includes(current.status) ? { status: "ASSIGNED" } : {}),
        });
      }
      case "status":
        return move(input.status, input.note);
      case "note":
        await logEvent(tx, current, actor, "NOTE", input.message);
        return current;
      case "respond":
        await logEvent(tx, current, actor, "RESPONSE", input.message);
        return save({ publicResponse: input.message, ...responded });
      case "linkCustomer": {
        const customer = await tx.customer.findFirst({ where: { id: input.customerId, restaurantId }, select: { id: true, name: true } });
        if (!customer) throw new NotFoundError("Customer not found.");
        await logEvent(tx, current, actor, "CUSTOMER", `Linked to ${customer.name ?? "customer"}`, { from: current.customerId, to: customer.id });
        await tx.serviceRecovery.updateMany({ where: { complaintId: current.id }, data: { customerId: customer.id } });
        return save({ customerId: customer.id, identityVerified: true });
      }
      case "activate":
        if (!current.onHold) throw new ConflictError("This complaint is already active.");
        await logEvent(tx, current, actor, "ACTIVATED", "Activated after being imported from an earlier review");
        // Deadlines and escalations count from today, not from the old review.
        return save({ onHold: false, reopenedAt: now, dueAt: isOpenComplaint(current.status) ? dueDate(settings, current.priority, now) : null });
      case "archive":
        if (input.archived && isOpenComplaint(current.status)) throw new ConflictError("Resolve the complaint before archiving it.");
        await logEvent(tx, current, actor, "ARCHIVED", input.archived ? "Archived" : "Restored from the archive");
        return save({ archivedAt: input.archived ? now : null });
      case "followUp":
        await assertStaff(tx, restaurantId, input.assignedToId);
        await tx.complaintFollowUp.create({ data: { restaurantId, complaintId: current.id, dueAt: input.dueAt, assignedToId: input.assignedToId || null, note: input.note || null, createdBy: actor.name } });
        await logEvent(tx, current, actor, "FOLLOW_UP", "Follow-up scheduled", { dueAt: input.dueAt.toISOString() });
        return current;
      case "completeFollowUp": {
        const open = await tx.complaintFollowUp.findFirst({ where: { id: input.followUpId, complaintId: current.id, completedAt: null } });
        if (!open) throw new ConflictError("This follow-up is already finished.");
        if (!can(viewer, "complaints.manage") && open.assignedToId !== viewer.userId) throw new ForbiddenError();
        await tx.complaintFollowUp.update({ where: { id: open.id }, data: { completedAt: now, completedBy: actor.name, outcome: input.outcome, outcomeNote: input.note || null } });
        await logEvent(tx, current, actor, "FOLLOW_UP", `Follow-up finished: ${input.outcome.toLowerCase().replaceAll("_", " ")}`, { note: input.note ?? null });
        if (REOPENING.includes(input.outcome)) {
          return CLOSED_COMPLAINTS.includes(current.status as never) ? move("REOPENED", "Reopened: the customer is not satisfied") : current;
        }
        if (input.outcome === "UNABLE_TO_CONTACT") {
          await tx.complaintFollowUp.create({ data: { restaurantId, complaintId: current.id, dueAt: new Date(now.getTime() + settings.followUpDays * DAY), assignedToId: open.assignedToId, createdBy: actor.name, note: "Try again" } });
          return current;
        }
        return save({ satisfaction: input.outcome });
      }
    }
  }, TX);

  await recordStaffActivitySafe(prisma, { restaurantId, userId: viewer.userId, action: `Complaint ${updated.reference}: ${input.action}`, entityType: "Complaint", entityId: updated.id });
  if (updated.firstResponseAt && !found.firstResponseAt || !isOpenComplaint(updated.status)) await endAlerts(restaurantId, { complaintId: updated.id });
  if (input.action === "assign") await notifyAssignee(updated, viewer);
  if (updated.customerId && ["completeFollowUp", "status"].includes(input.action)) await endReturningAlerts(restaurantId, updated.customerId, settings);
  return updated;
}

export function complaintWhere(viewer: Viewer, f: ComplaintFilters, now = new Date()): Prisma.ComplaintWhereInput {
  const contains = { contains: f.search, mode: "insensitive" as const };
  const phone = normalizePhone(f.search);
  return {
    AND: [
      visibleTo(viewer),
      { archivedAt: f.view === "archived" ? { not: null } : null },
      ...(f.search ? [{ OR: [{ reference: contains }, { title: contains }, { description: contains }, { contactName: contains }, { dishName: contains }, { contactEmail: contains }, ...(phone.length > 6 ? [{ contactPhone: phone }] : [])] }] : []),
      ...(f.view === "imported" ? [{ onHold: true }] : f.view ? [{ onHold: false }] : []),
      ...(f.view === "open" || f.view === "overdue" ? [{ status: { notIn: CLOSED_COMPLAINTS } }] : []),
      ...(f.view === "overdue" ? [{ dueAt: { lt: now } }] : []),
      ...(f.view === "followUps" ? [{ followUps: { some: { completedAt: null } } }] : []),
      ...(f.view === "recovery" ? [{ recoveries: { some: {} } }] : []),
    ],
    status: f.status || undefined, priority: f.priority || undefined, category: f.category || undefined, source: f.source || undefined,
    assignedToId: f.assignedToId || undefined, customerId: f.customerId || undefined,
    createdAt: f.from || f.to ? { gte: f.from, lt: f.to } : undefined,
  };
}

const LIST_FIELDS = {
  id: true, reference: true, title: true, category: true, categoryGroup: true, priority: true, status: true, source: true, contactName: true,
  dishName: true, dueAt: true, createdAt: true, resolvedAt: true, archivedAt: true, satisfaction: true, escalation: true, assignedToId: true,
  customerId: true, version: true, onHold: true, reviewRating: true, customer: { select: { name: true } },
  followUps: { where: { completedAt: null }, orderBy: { dueAt: "asc" }, take: 1, select: { id: true, dueAt: true, assignedToId: true } },
  _count: { select: { recoveries: true, attachments: true } },
} satisfies Prisma.ComplaintSelect;

/** Closed complaints move to the archive once the owner's retention period has passed. */
async function archiveOld(restaurantId: string, settings: ComplaintSettings, now: Date) {
  if (!settings.archiveAfterMonths) return;
  const before = new Date(now);
  before.setMonth(before.getMonth() - settings.archiveAfterMonths);
  await prisma.complaint.updateMany({ where: { restaurantId, status: { in: CLOSED_COMPLAINTS }, archivedAt: null, resolvedAt: { lt: before } }, data: { archivedAt: now } });
}

export async function listComplaints(viewer: Viewer, filters: ComplaintFilters) {
  const { restaurantId } = viewer;
  const { complaints: settings } = await readExperience(restaurantId);
  await importLegacyComplaints(restaurantId);
  await archiveOld(restaurantId, settings, new Date());
  const where = complaintWhere(viewer, filters);
  const [total, rows, staff] = await Promise.all([
    prisma.complaint.count({ where }),
    prisma.complaint.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (filters.page - 1) * filters.size, take: filters.size, select: LIST_FIELDS }),
    prisma.user.findMany({ where: { ...(await staffOf(restaurantId, { floor: false })), isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
  ]);
  return { total, rows, staff, categories: await categoriesOf(restaurantId), settings: { limit: settings.compensationApprovalLimit, enabled: settings.enabled } };
}

export async function complaintDetail(viewer: Viewer, complaintId: string) {
  await findVisible(viewer, complaintId);
  const full = can(viewer, "complaints.view");
  const row = await prisma.complaint.findUniqueOrThrow({
    where: { id: complaintId },
    include: {
      customer: { select: { id: true, name: true, phone: true, email: true, totalVisits: true } },
      events: { orderBy: { createdAt: "asc" } },
      attachments: { select: { id: true, fileName: true, mime: true, size: true, uploadedBy: true, createdAt: true } },
      recoveries: { orderBy: { createdAt: "desc" } },
      followUps: { orderBy: { dueAt: "asc" } },
    },
  });
  const [order, table, others, review, booking, delivery, station, waiter] = await Promise.all([
    row.orderId
      ? prisma.order.findUnique({
          where: { id: row.orderId },
          select: {
            id: true, orderNumber: true, orderType: true, status: true, totalAmount: true, createdAt: true,
            items: { select: { id: true, nameSnapshot: true, quantity: true } },
            payments: { where: { status: "SUCCEEDED" }, select: { id: true, method: true, amount: true, refunds: { select: { amount: true } } } },
          },
        })
      : null,
    row.tableId ? prisma.table.findUnique({ where: { id: row.tableId }, select: { number: true } }) : null,
    full && row.customerId
      ? prisma.complaint.findMany({ where: { restaurantId: row.restaurantId, customerId: row.customerId, id: { not: row.id } }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, reference: true, title: true, status: true, createdAt: true } })
      : [],
    row.reviewId ? prisma.review.findFirst({ where: { id: row.reviewId, restaurantId: row.restaurantId }, select: { id: true, rating: true, comment: true, createdAt: true, screening: { select: { reassess: true } } } }) : null,
    row.bookingId ? prisma.tableBooking.findFirst({ where: { id: row.bookingId, restaurantId: row.restaurantId }, select: { id: true, guestName: true, reservedFor: true, type: true } }) : null,
    row.deliveryId ? prisma.delivery.findUnique({ where: { id: row.deliveryId }, select: { deliveryCode: true } }) : null,
    row.stationId ? prisma.kitchenStation.findUnique({ where: { id: row.stationId }, select: { name: true } }) : null,
    row.waiterId ? prisma.user.findUnique({ where: { id: row.waiterId }, select: { name: true } }) : null,
  ]);
  const shown = { ...row, guestKey: undefined };
  return {
    ...shown,
    // Colleagues who only recorded or were given this complaint do not read the investigation.
    events: full ? row.events : row.events.filter((e) => e.actorId === viewer.userId || e.kind === "RESPONSE"),
    attachments: full ? row.attachments : row.attachments.filter((a) => a.uploadedBy === viewer.name),
    recoveries: row.recoveries.map((r) => ({ ...r, value: Number(r.value), percent: r.percent && Number(r.percent), reviewNote: full ? r.reviewNote : null })),
    order: order && {
      ...order, totalAmount: Number(order.totalAmount),
      payments: order.payments.map((p) => ({ id: p.id, method: p.method, amount: Number(p.amount), refundable: Number(p.amount) - p.refunds.reduce((sum, r) => sum + Number(r.amount), 0) })),
    },
    tableNumber: table?.number ?? null,
    customerCode: row.customerId && customerCode(row.customerId),
    review: review && { id: review.id, rating: review.rating, text: parseStructuredReviewComment(review.comment).writtenComment, createdAt: review.createdAt, reassess: review.screening?.reassess ?? false },
    // The review itself can be removed; the complaint keeps what it said.
    reviewRemoved: !!row.reviewId && !review,
    booking, deliveryCode: delivery?.deliveryCode ?? null, stationName: station?.name ?? null, waiterName: waiter?.name ?? null,
    otherComplaints: others,
    can: { manage: can(viewer, "complaints.manage"), approve: can(viewer, "complaints.approve"), view: full },
  };
}

const ATTACHMENT_TYPES: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8,
  "image/png": (b) => b.subarray(0, 4).toString("latin1") === "\x89PNG",
  "image/webp": (b) => b.subarray(8, 12).toString("latin1") === "WEBP",
  "application/pdf": (b) => b.subarray(0, 4).toString("latin1") === "%PDF",
};
const MAX_FILE = 1024 * 1024;

export async function addAttachment(viewer: Viewer, complaintId: string, file: File) {
  const complaint = await findVisible(viewer, complaintId);
  if (file.size > MAX_FILE) throw new AppError("Files can be up to 1 MB.", 413, "FILE_TOO_LARGE");
  const content = Buffer.from(await file.arrayBuffer());
  if (!ATTACHMENT_TYPES[file.type]?.(content)) throw new AppError("Attach a JPG, PNG, WebP or PDF file.", 415, "UNSUPPORTED_FILE");
  const fileName = file.name.replace(/[^\w.\- ]+/g, "_").slice(-100) || "file";
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Complaint" WHERE "id" = ${complaint.id} FOR UPDATE`;
    if ((await tx.complaintAttachment.count({ where: { complaintId } })) >= 5) throw new ConflictError("A complaint can have up to 5 files.");
    const saved = await tx.complaintAttachment.create({
      data: { restaurantId: viewer.restaurantId, complaintId, fileName, mime: file.type, size: content.length, content, uploadedBy: viewer.name },
      select: { id: true, fileName: true },
    });
    await logEvent(tx, complaint, staffActor(viewer), "ATTACHMENT", `Added ${fileName}`);
    return saved;
  }, TX);
}

export async function readAttachment(viewer: Viewer, complaintId: string, attachmentId: string) {
  await findVisible(viewer, complaintId);
  const file = await prisma.complaintAttachment.findFirst({ where: { id: attachmentId, complaintId, restaurantId: viewer.restaurantId } });
  if (!file || (!can(viewer, "complaints.view") && file.uploadedBy !== viewer.name)) throw new NotFoundError("File not found.");
  return file;
}

export async function saveCategories(viewer: Viewer, input: { group: string; name: string; isActive: boolean }) {
  const { restaurantId } = viewer;
  await prisma.complaintCategory.upsert({
    where: { restaurantId_name: { restaurantId, name: input.name } },
    create: { restaurantId, ...input },
    update: { isActive: input.isActive, group: input.group },
  });
  return categoriesOf(restaurantId);
}

/** Moves complaints that older versions kept inside service requests. The originals are left untouched. */
export async function importLegacyComplaints(restaurantId: string) {
  const rows = await prisma.serviceRequest.findMany({ where: { restaurantId, message: { startsWith: LEGACY_COMPLAINT_PREFIX } } });
  if (!rows.length) return;
  const parsed = rows.flatMap((row) => {
    const old = parseComplaintPayload(row.message);
    return old ? [{ row, old, id: `legacy-${row.id}` }] : [];
  });
  const done = new Set((await prisma.complaint.findMany({ where: { id: { in: parsed.map((p) => p.id) } }, select: { id: true } })).map((c) => c.id));
  for (const { row, old, id: complaintId } of parsed.filter((p) => !done.has(p.id))) {
    const event = (message: string, actorName: string, at: string, kind = "STATUS") => ({
      restaurantId, kind, message, actorName: actorName || "Staff", createdAt: Number.isNaN(Date.parse(at)) ? row.createdAt : new Date(at),
    });
    const resolved = !isOpenComplaint(old.status);
    await prisma.complaint.create({
      data: {
        id: complaintId, restaurantId, reference: old.reference || newReference(), title: old.title || old.category, category: old.category,
        categoryGroup: groupOfCategory(old.category), priority: old.priority, status: old.status, source: old.source, description: old.description,
        publicResponse: old.publicResolution || null, contactName: old.customerName, contactPhone: normalizePhone(old.customerPhone) || null,
        contactEmail: normalizeEmail(old.customerEmail) || null, tableId: row.tableId, dishName: old.dishName, createdAt: row.createdAt,
        resolvedAt: resolved ? (row.resolvedAt ?? row.createdAt) : null,
        events: {
          create: [
            event("Imported from the earlier complaint list", "System", row.createdAt.toISOString(), "CREATED"),
            ...(old.internalNotes ? [event(old.internalNotes, "Staff", row.createdAt.toISOString(), "NOTE")] : []),
            ...old.history.map((h) => event(h.note || `Status changed to ${h.to}`, h.by, h.at)),
          ],
        },
        // Earlier recoveries were notes only: no stock, bill or payment ever changed.
        recoveries: { create: old.recoveries.map((r) => ({ restaurantId, type: r.actionType, reason: r.reason || "Imported", status: r.completed ? "NOTED" : "CANCELLED", value: 0, requestedByName: "Imported", createdAt: new Date(r.createdAt) })) },
        followUps: { create: old.followUps.map((f) => ({ restaurantId, dueAt: new Date(f.dueAt), note: f.note, outcome: f.outcome, completedAt: f.completed ? new Date(f.completedAt ?? f.dueAt) : null })) },
      },
    }).catch((error: unknown) => {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    });
  }
}
