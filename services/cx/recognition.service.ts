import "server-only";
import type { CustomerRecognition, Prisma } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { can } from "@/lib/access";
import {
  attentionOf, audiencesOf, DISPATCH_CHECKLIST, instructionsFor, needsAttention, silenced, type Attention, type Audience,
} from "@/lib/cx/attention";
import type { ComplaintSettings } from "@/lib/cx/complaint-settings";
import {
  matchCustomer, normalizeEmail, normalizePhone, SERVICE_ATTENTION_META, type Identity, type ServiceAttentionState,
} from "@/lib/cx/recognition";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { orderScope, tableScope } from "@/lib/scope";
import { CLOSED_ORDER_STATUSES } from "@/lib/settlement";
import { careDays, careNetwork, linkedForCare, type Linked } from "@/services/organization/people.service";
import type { TenantSession } from "@/types";
import { endAlerts, raiseAlerts, type NewAlert } from "./alert.service";
import { cxReady } from "./ready";
import { readExperience } from "./settings.service";

type Db = Prisma.TransactionClient;
type Viewer = TenantSession & { restaurantId: string };

export type Channel = "QR_TABLE" | "GROUP" | "ONLINE_DELIVERY" | "TAKEAWAY" | "POS" | "BOOKING" | "WAITLIST" | "CHECK_IN";

export interface RecognitionContext {
  contextType: "GUEST" | "ORDER" | "BOOKING";
  contextId: string;
  channel: Channel;
  /** How this person introduced themselves here. */
  label?: string | null;
  sessionId?: string | null;
  orderId?: string | null;
  deliveryId?: string | null;
  bookingId?: string | null;
}

export const guestContextId = (sessionId: string, guestKey: string) => `${sessionId}:${guestKey}`;

/** Customers of this restaurant whose stored contact details could belong to this person. */
export async function findKnownCustomers(restaurantId: string, identity: Identity, db: Db = prisma) {
  const phone = normalizePhone(identity.phone);
  const emails = [identity.email, identity.verifiedEmail].map(normalizeEmail).filter(Boolean);
  const byPhone = phone
    ? await db.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Customer" WHERE "restaurantId" = ${restaurantId}
          AND right(regexp_replace(coalesce("phone", ''), '\\D', '', 'g'), 9) = ${phone.slice(-9)}`
    : [];
  const ids = [...byPhone.map((row) => row.id), ...(identity.customerId ? [identity.customerId] : [])];
  if (!ids.length && !emails.length) return [];
  return db.customer.findMany({
    where: { restaurantId, OR: [{ id: { in: ids } }, ...emails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } }))] },
    select: { id: true, name: true, email: true, phone: true },
  });
}

const COMPLAINT_FACTS = {
  id: true, category: true, categoryGroup: true, status: true, priority: true, satisfaction: true, resolvedAt: true,
  customerId: true, followUps: { select: { completedAt: true } },
} satisfies Prisma.ComplaintSelect;

/** Complaints made here, and recent ones the same verified person made in another branch. */
async function complaintsOf(restaurantId: string, customerIds: string[], linked: Map<string, Linked[]>, now = new Date()): Promise<Prisma.ComplaintWhereInput> {
  const elsewhere = [...linked.values()].flat().map((l) => l.customerId);
  const here = { restaurantId, customerId: { in: customerIds } };
  if (!elsewhere.length) return { ...here, onHold: false };
  const since = new Date(now.getTime() - (await careDays(restaurantId)) * 86_400_000);
  return { onHold: false, OR: [here, { customerId: { in: elsewhere }, createdAt: { gte: since } }] };
}

/** Which of these customers have a complaint that counts here. */
async function withComplaints(restaurantId: string, customerIds: string[]) {
  if (!customerIds.length) return new Set<string>();
  const linked = await linkedForCare(prisma, customerIds);
  const rows = await prisma.complaint.findMany({ where: await complaintsOf(restaurantId, customerIds, linked), select: { customerId: true }, distinct: ["customerId"] });
  return new Set(customerIds.filter((id) => ownAndLinked(rows, id, linked).length));
}

/** Customers of this branch who are known to have complained in another one. */
async function complainersElsewhere(restaurantId: string) {
  const network = await careNetwork(restaurantId);
  if (!network) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT mine."customerId" AS id
    FROM "OrganizationCustomerLink" mine
    JOIN "OrganizationCustomerLink" other ON other."organizationCustomerId" = mine."organizationCustomerId" AND other."customerId" <> mine."customerId"
    JOIN "Complaint" c ON c."customerId" = other."customerId" AND NOT c."onHold" AND c."createdAt" >= ${new Date(Date.now() - network.days * 86_400_000)}
    WHERE mine."restaurantId" = ${restaurantId}`;
  return rows.map((r) => r.id);
}

const ownAndLinked = <T extends { customerId: string | null }>(rows: T[], id: string, linked: Map<string, Linked[]>): (T & { branch?: string })[] =>
  rows.flatMap((row) => {
    if (row.customerId === id) return [row];
    const other = linked.get(id)?.find((l) => l.customerId === row.customerId);
    return other ? [{ ...row, branch: other.branch }] : [];
  });

/** Current service state for each customer that has complaints. */
export async function attentionForCustomers(restaurantId: string, customerIds: string[], settings: ComplaintSettings, now = new Date()) {
  const result = new Map<string, Attention>();
  if (!customerIds.length || !settings.enabled || !settings.recognitionEnabled) return result;
  const linked = await linkedForCare(prisma, customerIds);
  const complaints = await prisma.complaint.findMany({ where: await complaintsOf(restaurantId, customerIds, linked, now), select: COMPLAINT_FACTS });
  for (const id of new Set(customerIds)) {
    const own = ownAndLinked(complaints, id, linked);
    if (own.length) result.set(id, attentionOf(own, settings.attentionDays, now));
  }
  return result;
}

const CHANNEL_LABEL: Record<Channel, string> = {
  QR_TABLE: "at a table", GROUP: "in a group order", ONLINE_DELIVERY: "with a delivery order", TAKEAWAY: "with a takeaway order",
  POS: "at the counter", BOOKING: "with a booking", WAITLIST: "on the waitlist", CHECK_IN: "and has checked in",
};

const TEAMS: Record<Channel, { audience: Audience; href: string }[]> = {
  QR_TABLE: [{ audience: "FLOOR", href: "/dashboard/floor-map" }, { audience: "KITCHEN", href: "/dashboard/kitchen" }],
  GROUP: [{ audience: "FLOOR", href: "/dashboard/floor-map" }, { audience: "KITCHEN", href: "/dashboard/kitchen" }],
  ONLINE_DELIVERY: [{ audience: "DELIVERY", href: "/dashboard/delivery" }, { audience: "KITCHEN", href: "/dashboard/kitchen" }],
  TAKEAWAY: [{ audience: "BILLING", href: "/dashboard/pos" }, { audience: "KITCHEN", href: "/dashboard/kitchen" }],
  POS: [{ audience: "BILLING", href: "/dashboard/pos" }, { audience: "FLOOR", href: "/dashboard/orders" }],
  BOOKING: [{ audience: "RECEPTION", href: "/dashboard/bookings" }],
  WAITLIST: [{ audience: "RECEPTION", href: "/dashboard/bookings" }],
  CHECK_IN: [{ audience: "FLOOR", href: "/dashboard/floor-map" }, { audience: "RECEPTION", href: "/dashboard/bookings" }],
};

/** Where a manager finds the visit itself. */
const PLACE: Record<Channel, string> = {
  QR_TABLE: "/dashboard/floor-map", GROUP: "/dashboard/floor-map", ONLINE_DELIVERY: "/dashboard/delivery", TAKEAWAY: "/dashboard/orders", POS: "/dashboard/orders",
  BOOKING: "/dashboard/bookings", WAITLIST: "/dashboard/bookings", CHECK_IN: "/dashboard/bookings",
};

const RETURNING = "/dashboard/customers/complaints?tab=returning";

/** One stay, meal or delivery. A booking, check-in and repeat orders close together are the same visit. */
const VISIT_MS = 12 * 3_600_000;

export interface History {
  previousComplaints: number;
  lastComplaintAt: Date;
  /** The complaint to act on first. */
  complaint: { id: string; reference: string; title: string; version: number };
  /** Set when it happened in another branch, which then keeps the complaint. */
  branch: string | null;
  followUpId: string | null;
}

/** What a manager is told about each returning customer. */
async function historyOf(restaurantId: string, customerIds: string[], states: Map<string, Attention>) {
  const linked = await linkedForCare(prisma, customerIds);
  const rows = customerIds.length
    ? await prisma.complaint.findMany({
        where: await complaintsOf(restaurantId, customerIds, linked), orderBy: { createdAt: "desc" },
        select: { id: true, reference: true, title: true, category: true, version: true, createdAt: true, customerId: true, followUps: { where: { completedAt: null }, orderBy: { dueAt: "asc" }, take: 1, select: { id: true } } },
      })
    : [];
  return new Map(customerIds.flatMap((id): [string, History][] => {
    const own = ownAndLinked(rows, id, linked);
    if (!own.length) return [];
    const active = new Set(states.get(id)?.active.map((c) => c.id));
    const { id: complaintId, reference, title, category, version, followUps, branch } = own.find((r) => active.has(r.id)) ?? own[0];
    return [[id, { previousComplaints: own.length, lastComplaintAt: own[0].createdAt, complaint: { id: complaintId, reference, version, title: branch ? category : title }, branch: branch ?? null, followUpId: branch ? null : followUps[0]?.id ?? null }]];
  }));
}

const daysAgo = (date: Date) => {
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  return days < 1 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`;
};

const VISIT_PREFIX = "returning:";

/** Ends the notices about a returning customer once nothing about them needs attention. */
export async function endReturningAlerts(restaurantId: string, customerId: string, settings: ComplaintSettings, elsewhere = true) {
  const attention = (await attentionForCustomers(restaurantId, [customerId], settings)).get(customerId);
  if (attention && needsAttention(attention.state)) return;
  // Another branch can hold a notice about this very record, when only a typed contact matched.
  await prisma.staffAlert.updateMany({ where: { endedAt: null, dedupeKey: { startsWith: `${VISIT_PREFIX}${customerId}:` } }, data: { endedAt: new Date() } });
  // Other branches may have been told about the same complaint.
  if (!elsewhere) return;
  for (const other of (await linkedForCare(prisma, [customerId])).get(customerId) ?? []) {
    await endReturningAlerts(other.restaurantId, other.customerId, (await readExperience(other.restaurantId)).complaints, false);
  }
}

/** Raises each notice once per visit, however many orders, refreshes or channels are involved. */
async function raiseForVisit(restaurantId: string, customerId: string, alerts: NewAlert[]) {
  const prefix = `${VISIT_PREFIX}${customerId}:`;
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${prefix}))) AS locked`;
    const recent = await tx.staffAlert.findMany({ where: { restaurantId, dedupeKey: { startsWith: prefix }, createdAt: { gte: new Date(Date.now() - VISIT_MS) } }, select: { dedupeKey: true } });
    const told = new Set(recent.map((a) => a.dedupeKey.slice(prefix.length).split(":")[0]));
    return raiseAlerts(restaurantId, alerts.filter((a) => !told.has(a.key)).map((a) => ({ ...a, key: `${prefix}${a.key}:${a.contextId}` })), tx);
  });
}

/**
 * Tells managers that a phone number or email typed here belongs to a complaint in another branch.
 * A typed contact proves nothing, so nobody is joined, no other team hears of it and no history is shown.
 */
async function alertUnproven(restaurantId: string, context: RecognitionContext, identity: Identity, customerId: string | null, settings: ComplaintSettings) {
  const network = settings.returningAlertsEnabled ? await careNetwork(restaurantId) : null;
  if (!network) return;
  const own = customerId ? await prisma.customer.findUnique({ where: { id: customerId }, select: { phone: true, email: true } }) : null;
  const phone = normalizePhone(identity.phone || own?.phone), email = normalizeEmail(identity.verifiedEmail || identity.email || own?.email);
  if (!phone && !email) return;
  const found = await prisma.$queryRaw<{ id: string; phone: string | null; email: string | null; branch: string }[]>`
    SELECT DISTINCT c.id, c.phone, c.email, r.name AS branch
    FROM "Complaint" k JOIN "Customer" c ON c.id = k."customerId" JOIN "Branch" b ON b."restaurantId" = k."restaurantId" JOIN "Restaurant" r ON r.id = k."restaurantId"
    WHERE b."organizationId" = ${network.organizationId} AND k."restaurantId" <> ${restaurantId} AND NOT k."onHold" AND k."createdAt" >= ${new Date(Date.now() - network.days * 86_400_000)}
      AND ((${phone} <> '' AND right(regexp_replace(coalesce(c.phone, ''), '\\D', '', 'g'), 9) = ${phone.slice(-9)}) OR (${email} <> '' AND lower(c.email) = ${email}))`;
  const linked = customerId ? (await linkedForCare(prisma, [customerId])).get(customerId) ?? [] : [];
  const others = found.filter((c) => (normalizePhone(c.phone) === phone || normalizeEmail(c.email) === email) && !linked.some((l) => l.customerId === c.id));
  if (!others.length) return;
  const complaints = await prisma.complaint.findMany({ where: { customerId: { in: others.map((c) => c.id) }, onHold: false }, select: COMPLAINT_FACTS });
  for (const other of others) {
    const attention = attentionOf(complaints.filter((c) => c.customerId === other.id), settings.attentionDays, new Date());
    if (!needsAttention(attention.state)) continue;
    await raiseForVisit(restaurantId, other.id, [{
      key: "POSSIBLE", audience: ["OWNER", "MANAGEMENT"], contextId: context.contextId, href: PLACE[context.channel],
      title: "Possible returning guest",
      message: `${context.label || "A guest"} is here ${CHANNEL_LABEL[context.channel]}. The same contact had a complaint at ${other.branch}. Confirm who they are before mentioning it.`,
    }]);
  }
}

async function alertTeams(row: CustomerRecognition, settings: ComplaintSettings) {
  if (!settings.staffAlertsEnabled && !settings.returningAlertsEnabled) return;
  if (row.confidence === "UNCERTAIN") {
    const known = await withComplaints(row.restaurantId, row.candidates as string[]);
    if (!known.size || !settings.returningAlertsEnabled) return;
    await raiseAlerts(row.restaurantId, [{
      key: `recognition:${row.id}:confirm`, audience: ["MANAGEMENT"], contextId: row.id, href: RETURNING,
      title: "Possible returning customer",
      message: `${row.label || "A guest"} is here ${CHANNEL_LABEL[row.channel as Channel]}. Confirm who they are before using any history.`,
    }]);
    return;
  }
  if (!row.customerId) return;
  const attention = (await attentionForCustomers(row.restaurantId, [row.customerId], settings)).get(row.customerId);
  if (!attention || !needsAttention(attention.state)) return;

  const [table, customer, histories] = await Promise.all([
    row.sessionId ? prisma.table.findFirst({ where: { activeSessionId: row.sessionId }, orderBy: { number: "asc" }, select: { number: true, assignedWaiterId: true } }) : null,
    prisma.customer.findUnique({ where: { id: row.customerId }, select: { name: true } }),
    historyOf(row.restaurantId, [row.customerId], new Map([[row.customerId, attention]])),
  ]);
  const history = histories.get(row.customerId)!;
  const off = silenced(settings);
  const severity = attention.state === "CRITICAL" ? "urgent" : "warning";
  const teams: NewAlert[] = !settings.staffAlertsEnabled ? [] : TEAMS[row.channel as Channel].flatMap(({ audience, href }) => {
    const steps = off.includes(audience) ? [] : instructionsFor(attention.active, [audience]);
    if (!steps.length) return [];
    return [{
      key: audience, audience: [audience], severity, href, contextId: row.id,
      userId: audience === "FLOOR" ? table?.assignedWaiterId : null,
      title: { KITCHEN: "Service Quality Check", DELIVERY: "Delivery Quality Check" }[audience as string] ?? "Guest needs extra care",
      message: steps.join(" "),
    }];
  });
  const steps = instructionsFor(attention.active, ["FLOOR", "KITCHEN", "DELIVERY", "RECEPTION", "BILLING"]);
  const raised = await raiseForVisit(row.restaurantId, row.customerId, [
    ...(!settings.returningAlertsEnabled ? [] : [{
      key: "MANAGER", audience: ["OWNER", "MANAGEMENT"] as Audience[], severity: severity as NewAlert["severity"], contextId: row.id,
      href: history.branch ? RETURNING : `/dashboard/customers/complaints?open=${history.complaint.id}`,
      title: history.branch ? "Returning guest: service attention required" : "Returning customer: service attention",
      message: [
        `${customer?.name || row.label || "Customer"} is back ${table ? `at table ${table.number}` : CHANNEL_LABEL[row.channel as Channel]}.`,
        `Previous complaints: ${history.previousComplaints}. Last: ${daysAgo(history.lastComplaintAt)}.`,
        history.branch ? `Previous concern: ${history.complaint.title}, at ${history.branch}.` : `Previous issue: ${history.complaint.title}.`,
        `Recommended: ${steps[0] ?? SERVICE_ATTENTION_META[attention.state].guidance}`,
      ].join(" "),
    }]),
    ...teams,
  ]);
  if (raised) await noteElsewhere(row.restaurantId, attention.active, "The guest came to {branch}. The team there was told what to check.", "System");
}

/** Keeps the original complaint's history complete when another branch looks after the guest. */
async function noteElsewhere(restaurantId: string, active: Attention["active"], message: string, actorName: string, actorId?: string) {
  const ids = active.filter((c) => c.branch).map((c) => c.id);
  if (!ids.length) return;
  const [here, complaints] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true } }),
    prisma.complaint.findMany({ where: { id: { in: ids } }, select: { id: true, restaurantId: true } }),
  ]);
  await prisma.complaintEvent.createMany({
    data: complaints.map((c) => ({ restaurantId: c.restaurantId, complaintId: c.id, kind: "BRANCH", message: message.replace("{branch}", here.name), data: { branchId: restaurantId }, actorId, actorName })),
  });
}

/**
 * Notes who is behind an order, table or booking. Runs after the business action
 * has been saved and never fails it. Calling it again only improves the match.
 */
export async function recognize(restaurantId: string, context: RecognitionContext, identity: Identity) {
  try {
    if (!(await cxReady())) return;
    const { complaints: settings } = await readExperience(restaurantId);
    if (!settings.enabled || !settings.recognitionEnabled) return;
    const match = matchCustomer(identity, await findKnownCustomers(restaurantId, identity));
    await alertUnproven(restaurantId, context, identity, match.customerId, settings);
    if (match.confidence === "NONE") return;

    const { contextType, contextId, ...links } = context;
    if (match.customerId && !links.label) {
      links.label = (await prisma.customer.findUnique({ where: { id: match.customerId }, select: { name: true } }))?.name;
    }
    const key = { restaurantId_contextType_contextId: { restaurantId, contextType, contextId } };
    const existing = await prisma.customerRecognition.findUnique({ where: key });
    // A confirmed person is never replaced by a guess.
    const found = existing?.confidence === "CONFIRMED" && match.confidence === "UNCERTAIN"
      ? {}
      : { confidence: match.confidence, matchedBy: match.matchedBy, customerId: match.customerId, candidates: match.candidates };
    const row = await prisma.customerRecognition.upsert({
      where: key,
      create: { restaurantId, contextType, contextId, ...links, confidence: match.confidence, matchedBy: match.matchedBy, customerId: match.customerId, candidates: match.candidates },
      update: { ...links, ...found },
    });
    await alertTeams(row, settings);
  } catch (error) {
    console.error("[RECOGNITION_ERROR]", context.contextType, error instanceof Error ? error.name : "unknown");
  }
}

/** Staff saying who this person is, or that they are none of the suggested customers. */
export async function confirmRecognition(viewer: Viewer, id: string, customerId: string | null) {
  const { restaurantId } = viewer;
  const row = await prisma.customerRecognition.findFirst({ where: { id, restaurantId } });
  if (!row) throw new NotFoundError("This visit was not found.");
  if (customerId && !(row.candidates as string[]).includes(customerId)) throw new ConflictError("Choose one of the suggested customers.");

  await endAlerts(restaurantId, { contextId: id });
  if (!customerId) {
    // Orders filed under a suggested customer do not belong to them after all.
    await prisma.$transaction([
      prisma.order.updateMany({
        where: {
          restaurantId, customerId: { in: row.candidates as string[] },
          ...(row.contextType === "GUEST" ? { diningSessionId: row.sessionId ?? "", guestKey: row.contextId.split(":")[1] } : { id: row.orderId ?? "" }),
        },
        data: { customerId: null },
      }),
      prisma.customerRecognition.delete({ where: { id } }),
    ]);
    return;
  }
  const updated = await prisma.$transaction(async (tx) => {
    // An order the guest placed with typed details now belongs to the confirmed customer.
    if (row.contextType === "ORDER") await tx.order.updateMany({ where: { id: row.contextId, restaurantId }, data: { customerId } });
    if (row.contextType === "GUEST") {
      const guestKey = row.contextId.split(":")[1];
      const { sessionId } = row;
      await tx.order.updateMany({ where: { restaurantId, diningSessionId: sessionId, guestKey }, data: { customerId } });
      await tx.guestParticipant.updateMany({ where: { sessionId: sessionId ?? "", guestKey }, data: { customerId } });
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: viewer.userId, action: "Confirmed a returning customer's identity", entityType: "Customer", entityId: customerId });
    return tx.customerRecognition.update({
      where: { id },
      data: { customerId, confidence: "CONFIRMED", matchedBy: "STAFF", confirmedBy: viewer.name },
    });
  });
  const { complaints } = await readExperience(restaurantId);
  await alertTeams(updated, complaints);
}

export async function acknowledgeRecognition(viewer: Viewer, id: string) {
  const { count } = await prisma.customerRecognition.updateMany({
    where: { id, restaurantId: viewer.restaurantId, acknowledgedAt: null },
    data: { acknowledgedAt: new Date(), acknowledgedBy: viewer.name },
  });
  if (!count) return;
  await endAlerts(viewer.restaurantId, { contextId: id });
  const row = await prisma.customerRecognition.findUniqueOrThrow({ where: { id }, select: { customerId: true } });
  if (!row.customerId) return;
  const { complaints } = await readExperience(viewer.restaurantId);
  const attention = (await attentionForCustomers(viewer.restaurantId, [row.customerId], complaints)).get(row.customerId);
  await noteElsewhere(viewer.restaurantId, attention?.active ?? [], "{branch} looked after the guest on a later visit.", viewer.name ?? "Staff", viewer.userId);
}

export interface AttentionView {
  id: string;
  state: ServiceAttentionState;
  uncertain: boolean;
  name: string | null;
  steps: string[];
  /** For managers only. */
  issues?: string[];
  history?: History;
  customerId?: string | null;
  checklist?: string[];
  compensation?: { type: string; value: number; status: string }[];
  acknowledged: boolean;
  tableIds: string[];
  orderIds: string[];
  deliveryId: string | null;
  bookingId: string | null;
}

/** Everything a team member may know about who is here now, limited to their role and area. */
export async function activeAttention(viewer: Viewer): Promise<AttentionView[]> {
  const { restaurantId } = viewer;
  if (!(await cxReady())) return [];
  const { complaints: settings } = await readExperience(restaurantId);
  const audiences = audiencesOf(viewer).filter((audience) => !silenced(settings).includes(audience));
  if (!settings.enabled || !settings.recognitionEnabled || !audiences.length) return [];

  const manager = audiences.includes("MANAGEMENT");
  const rider = can(viewer, "delivery.rider_only") && !can(viewer, "delivery.manage");
  const [tables, orders, bookings] = await Promise.all([
    prisma.table.findMany({ where: { restaurantId, activeSessionId: { not: null }, ...tableScope(viewer) }, select: { id: true, activeSessionId: true } }),
    prisma.order.findMany({
      where: {
        restaurantId, status: { notIn: CLOSED_ORDER_STATUSES }, AND: orderScope(viewer),
        ...(rider ? { delivery: { rider: { riderCode: viewer.riderCode ?? "" } } } : {}),
      },
      select: { id: true, diningSessionId: true, guestKey: true },
    }),
    manager || audiences.includes("RECEPTION")
      ? prisma.tableBooking.findMany({ where: { restaurantId, status: { in: ["WAITING", "CONFIRMED", "READY"] } }, select: { id: true } })
      : [],
  ]);
  const sessionIds = rider ? [] : tables.map((t) => t.activeSessionId!);
  const rows = await prisma.customerRecognition.findMany({
    where: {
      restaurantId,
      OR: [
        { sessionId: { in: sessionIds } },
        { orderId: { in: orders.map((o) => o.id) } },
        { bookingId: { in: bookings.map((b) => b.id) } },
      ],
    },
    orderBy: { createdAt: "desc" },
  });

  const customerIds = rows.flatMap((r) => (r.confidence === "CONFIRMED" && r.customerId ? [r.customerId] : []));
  const states = await attentionForCustomers(restaurantId, customerIds, settings);
  const seesMoney = manager || audiences.includes("BILLING") || audiences.includes("FINANCE");
  const recoveries = seesMoney && customerIds.length
    ? await prisma.serviceRecovery.findMany({
        where: { restaurantId, customerId: { in: customerIds }, status: { in: ["APPROVED", "COMPLETED"] }, value: { gt: 0 } },
        select: { customerId: true, type: true, value: true, status: true },
        orderBy: { createdAt: "desc" },
        take: 50,
      })
    : [];
  const suspects = manager ? rows.filter((r) => r.confidence === "UNCERTAIN").flatMap((r) => r.candidates as string[]) : [];
  const withHistory = await withComplaints(restaurantId, suspects);
  const histories = manager ? await historyOf(restaurantId, customerIds, states) : new Map<string, History>();
  const kitchenOnly = audiences.every((a) => a === "KITCHEN");

  return rows.flatMap((row): AttentionView[] => {
    const uncertain = row.confidence === "UNCERTAIN";
    if (uncertain && !(row.candidates as string[]).some((id) => withHistory.has(id))) return [];
    const attention = row.customerId ? states.get(row.customerId) : undefined;
    if (!uncertain && (!attention || attention.state === "NORMAL")) return [];

    const steps = attention ? instructionsFor(attention.active, audiences) : [];
    // Teams without instructions have nothing to act on, so they are told nothing.
    if (!manager && !steps.length) return [];
    const orderIds = row.orderId
      ? [row.orderId]
      : row.contextType === "GUEST"
        ? orders.filter((o) => o.guestKey && o.diningSessionId === row.sessionId && row.contextId.endsWith(`:${o.guestKey}`)).map((o) => o.id)
        : [];
    return [{
      id: row.id,
      state: attention?.state ?? "NORMAL",
      uncertain,
      name: kitchenOnly ? null : row.label,
      steps,
      issues: manager ? attention?.active.map((c) => c.category) : undefined,
      history: manager && row.customerId ? histories.get(row.customerId) : undefined,
      customerId: manager ? row.customerId : undefined,
      checklist: row.deliveryId && (manager || audiences.includes("DELIVERY")) ? DISPATCH_CHECKLIST : undefined,
      compensation: seesMoney
        ? recoveries.filter((r) => r.customerId === row.customerId).map((r) => ({ type: r.type, value: Number(r.value), status: r.status }))
        : undefined,
      acknowledged: !!row.acknowledgedAt,
      tableIds: tables.filter((t) => t.activeSessionId === row.sessionId).map((t) => t.id),
      orderIds,
      deliveryId: row.deliveryId,
      bookingId: row.bookingId,
    }];
  });
}

/** The Returning Customers list: people with a complaint history who came back. */
export async function listReturning(viewer: Viewer, page: number, size = 20) {
  const { restaurantId } = viewer;
  const { complaints: settings } = await readExperience(restaurantId);
  const complainers = await prisma.complaint.findMany({ where: { restaurantId, customerId: { not: null } }, select: { customerId: true }, distinct: ["customerId"] });
  const ids = [...new Set([...complainers.map((c) => c.customerId!), ...(await complainersElsewhere(restaurantId))])];
  const suspects = ids.map((id) => ({ candidates: { array_contains: [id] } }));
  const where: Prisma.CustomerRecognitionWhereInput = {
    restaurantId,
    OR: [{ customerId: { in: ids } }, { confidence: "UNCERTAIN", OR: suspects.slice(0, 500) }],
  };
  if (!ids.length) return { total: 0, rows: [] };
  const [total, rows] = await Promise.all([
    prisma.customerRecognition.count({ where }),
    prisma.customerRecognition.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * size, take: size }),
  ]);
  const people = await prisma.customer.findMany({
    where: { restaurantId, id: { in: rows.flatMap((r) => [...(r.candidates as string[]), ...(r.customerId ? [r.customerId] : [])]) } },
    select: { id: true, name: true, phone: true, email: true },
  });
  const states = await attentionForCustomers(restaurantId, people.map((p) => p.id), settings);
  const nameOf = (id: string | null) => people.find((p) => p.id === id);
  return {
    total,
    rows: rows.map((r) => ({
      id: r.id, channel: r.channel, label: r.label, confidence: r.confidence, matchedBy: r.matchedBy, confirmedBy: r.confirmedBy,
      acknowledgedBy: r.acknowledgedBy, acknowledgedAt: r.acknowledgedAt, createdAt: r.createdAt,
      customer: nameOf(r.customerId) ?? null,
      state: r.customerId ? (states.get(r.customerId)?.state ?? "NORMAL") : null,
      issues: r.customerId ? (states.get(r.customerId)?.active.map((c) => c.category) ?? []) : [],
      candidates: r.confidence === "UNCERTAIN" ? (r.candidates as string[]).flatMap((id) => nameOf(id) ?? []) : [],
    })),
  };
}

/** Tells staff who a phone number or email could belong to, with service state but no complaint text. */
export async function lookupCustomer(viewer: Viewer, identity: Pick<Identity, "customerId" | "phone" | "email">) {
  const { complaints: settings } = await readExperience(viewer.restaurantId);
  const known = await findKnownCustomers(viewer.restaurantId, identity);
  const match = matchCustomer(identity, known);
  const manager = can(viewer, "complaints.view");
  const states = manager || match.confidence === "CONFIRMED"
    ? await attentionForCustomers(viewer.restaurantId, match.candidates, settings)
    : new Map<string, Attention>();
  const audiences = audiencesOf(viewer).filter((a) => !silenced(settings).includes(a));
  return {
    confidence: match.confidence,
    matchedBy: match.matchedBy,
    customers: known.filter((c) => match.candidates.includes(c.id)).map((c) => ({
      ...c,
      state: states.get(c.id)?.state ?? "NORMAL",
      steps: instructionsFor(states.get(c.id)?.active ?? [], audiences),
    })),
  };
}
