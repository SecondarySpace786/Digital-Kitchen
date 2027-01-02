import "server-only";
import { z } from "zod";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { HubHealth } from "@/lib/local-hub/cloud-protocol";
import { HEALTH, healthOf, type Health, type Limits } from "@/lib/organization/health";
import { parseOrganizationSettings, type OrganizationSettings } from "@/lib/organization/settings";
import { stockState } from "@/lib/organization/stock";
import { FINISHED } from "@/lib/organization/transfers";
import { CLOSED_COMPLAINTS } from "@/lib/cx/complaints";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cxReady } from "@/services/cx/ready";
import { analyticsReady } from "@/services/analytics/ready";
import { localHubReady } from "@/services/local-hub/ready";
import { offlineReady } from "@/services/offline/ready";
import { id, logOrganization, orgAction, readBranches, requireEverywhere, type OrgActor, type OrgBranch, type OrgResource } from "./context";
import { stockLines } from "./stock.service";

type Counted = { id: string; n: number }[];
const counts = (rows: Counted) => new Map(rows.map((r) => [r.id, r.n]));

export async function branchHealth(branches: OrgBranch[], limits: Limits, now = new Date()) {
  const ids = branches.map((b) => b.id);
  if (!ids.length) return [];
  const own = Prisma.sql`"restaurantId" = ANY(${ids}::text[])`;
  const [cx, hubs, offline] = await Promise.all([cxReady(), localHubReady(), offlineReady()]);
  const [contact, hubRows, hubReview, saleReview, devices, stations, complaints, transfers, shifts, stock, demo] = await Promise.all([
    prisma.$queryRaw<{ id: string; at: Date | null }[]>`
      SELECT r.id, GREATEST(
        (SELECT MAX(l."lastSeenAt") FROM "LoginSession" l JOIN "User" u ON u.id = l."userId" WHERE u."restaurantId" = r.id AND l.success AND l."createdAt" > ${new Date(now.getTime() - 60 * 86_400_000)}
          -- Somebody with work in other branches may have been there instead.
          AND NOT EXISTS (SELECT 1 FROM "OrganizationGrant" g WHERE g."userId" = u.id AND g."revokedAt" IS NULL AND NOT (g.scope = 'BRANCHES' AND g."branchIds" = ARRAY[r.id]))),
        (SELECT a."createdAt" FROM "StaffActivityLog" a WHERE a."restaurantId" = r.id ORDER BY a."createdAt" DESC LIMIT 1),
        (SELECT o."createdAt" FROM "Order" o WHERE o."restaurantId" = r.id AND o."guestKey" IS NULL ORDER BY o."createdAt" DESC LIMIT 1)) AS at
      FROM "Restaurant" r WHERE r.id = ANY(${ids}::text[])`,
    hubs ? prisma.localHub.findMany({ where: { activeFor: { in: ids } }, select: { id: true, restaurantId: true, name: true, version: true, lastSeenAt: true, health: true } }) : [],
    hubs ? prisma.$queryRaw<Counted>`SELECT "restaurantId" AS id, COUNT(*)::int AS n FROM "LocalHubOperation" WHERE ${own} AND status = 'REVIEW' GROUP BY 1` : [],
    offline ? prisma.$queryRaw<Counted>`SELECT "restaurantId" AS id, COUNT(*)::int AS n FROM "OfflineSale" WHERE ${own} AND status = 'REVIEW' GROUP BY 1` : [],
    hubs ? prisma.$queryRaw<Counted>`SELECT "restaurantId" AS id, COUNT(*)::int AS n FROM "LocalHubDevice" WHERE ${own} AND status = 'TRUSTED' AND "revokedAt" IS NULL GROUP BY 1` : [],
    prisma.$queryRaw<Counted>`SELECT "restaurantId" AS id, COUNT(*)::int AS n FROM "KitchenStation" WHERE ${own} AND "isActive" GROUP BY 1`,
    cx ? prisma.$queryRaw<Counted>`SELECT "restaurantId" AS id, COUNT(*)::int AS n FROM "Complaint" WHERE ${own} AND NOT "onHold" AND NOT (status = ANY(${[...CLOSED_COMPLAINTS]}::text[])) GROUP BY 1` : [],
    prisma.$queryRaw<Counted>`
      SELECT b.id, COUNT(*)::int AS n FROM unnest(${ids}::text[]) AS b(id) JOIN "StockTransfer" t ON b.id IN (t."fromId", t."toId") WHERE NOT (t.status = ANY(${[...FINISHED]}::text[])) GROUP BY 1`,
    prisma.$queryRaw<Counted>`SELECT "restaurantId" AS id, COUNT(DISTINCT "userId")::int AS n FROM "StaffShift" WHERE ${own} AND "clockOutAt" IS NULL AND "clockInAt" > ${new Date(now.getTime() - 86_400_000)} GROUP BY 1`,
    stockLines(ids, now),
    prisma.demoWorkspace.findMany({ where: { restaurantId: { in: ids } }, select: { restaurantId: true } }),
  ]);
  const at = new Map(contact.map((c) => [c.id, c.at]));
  const [review, sales, device, station, complaint, transfer, shift] = [hubReview, saleReview, devices, stations, complaints, transfers, shifts].map(counts);
  return branches.map((branch) => {
    const hub = hubRows.find((h) => h.restaurantId === branch.id);
    const reported = hub?.health as HubHealth | null | undefined;
    const conflicts = (review.get(branch.id) ?? 0) + (sales.get(branch.id) ?? 0);
    // A simulated Hub has no clock of its own. It is read at the moment it was made up, so its state does not change by itself.
    const simulatedAt = demo.some((d) => d.restaurantId === branch.id) ? (reported as { simulatedAt?: string } | null | undefined)?.simulatedAt : undefined;
    const health: Health = healthOf({
      operating: branch.status, lastContactAt: simulatedAt ? hub!.lastSeenAt : at.get(branch.id) ?? null, conflicts,
      hub: hub ? { lastSeenAt: hub.lastSeenAt, resting: !!reported?.resting, pending: reported?.pending ?? 0, review: reported?.review ?? 0, devicesOnline: reported?.devicesOnline ?? 0, kitchensOnline: reported?.kitchensOnline ?? 0, databaseOk: reported?.databaseOk ?? true } : null,
    }, limits, simulatedAt ? new Date(simulatedAt) : now);
    const states = stock.filter((l) => l.branchId === branch.id).map(stockState);
    return {
      id: branch.id, name: branch.name, code: branch.code, kind: branch.kind, city: branch.city, status: branch.status, ...health,
      /** A demo Hub is drawn from sample data, not from a computer in a restaurant. */
      simulated: demo.some((d) => d.restaurantId === branch.id),
      hub: hub ? { name: hub.name, version: hub.version, lastSeenAt: hub.lastSeenAt, pending: reported?.pending ?? 0, review: reported?.review ?? 0, devicesOnline: reported?.devicesOnline ?? 0, kitchensOnline: reported?.kitchensOnline ?? 0, devices: device.get(branch.id) ?? 0 } : null,
      conflicts, stations: station.get(branch.id) ?? 0, onShift: shift.get(branch.id) ?? 0, complaints: complaint.get(branch.id) ?? 0, transfers: transfer.get(branch.id) ?? 0,
      lowStock: states.filter((s) => s === "LOW").length, outOfStock: states.filter((s) => s === "OUT").length,
    };
  });
}
export type BranchHealth = Awaited<ReturnType<typeof branchHealth>>[number];

interface Raised { branchId: string; kind: string; key: string; severity: "urgent" | "warning"; title: string; message: string; href: string }
const HREF = "/dashboard/organization";
const HOUR = 3_600_000;

/** What is wrong right now. One line per situation, whatever the number of checks. */
async function situations(organizationId: string, branches: OrgBranch[], limits: Limits, now: Date): Promise<Raised[]> {
  const rows = await branchHealth(branches, limits, now);
  const working = rows.filter((r) => ["ACTIVE", "CLOSED"].includes(r.status));
  const ids = working.map((r) => r.id);
  const week = new Date(now.getTime() - 7 * 86_400_000), day = new Date(now.getTime() - 86_400_000);
  const [late, complaints, kitchen] = await Promise.all([
    prisma.stockTransfer.findMany({ where: { organizationId, OR: [{ status: "DISPUTED" }, { status: { in: ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"] }, dispatchedAt: { lt: new Date(now.getTime() - 48 * HOUR) } }] }, select: { id: true, number: true, toId: true, status: true } }),
    (await cxReady()) ? prisma.$queryRaw<{ id: string; complaints: number; orders: number }[]>`
      SELECT c.id, c.n AS complaints, (SELECT COUNT(*)::int FROM "Order" o WHERE o."restaurantId" = c.id AND o."createdAt" >= ${week} AND o.status <> 'CANCELLED') AS orders
      FROM (SELECT "restaurantId" AS id, COUNT(*)::int AS n FROM "Complaint" WHERE "restaurantId" = ANY(${ids}::text[]) AND NOT "onHold" AND "createdAt" >= ${week} GROUP BY 1) c` : [],
    prisma.$queryRaw<{ id: string; minutes: number; orders: number }[]>`
      SELECT "restaurantId" AS id, AVG(EXTRACT(EPOCH FROM "readyAt" - "approvedAt") / 60)::float8 AS minutes, COUNT(*)::int AS orders FROM "Order"
      WHERE "restaurantId" = ANY(${ids}::text[]) AND "createdAt" >= ${day} AND "readyAt" > "approvedAt" GROUP BY 1`,
  ]);
  const nameOf = (branchId: string) => branches.find((b) => b.id === branchId)?.name ?? "A branch";
  return [
    ...working.flatMap((r): Raised[] => {
      const alert = (kind: string, severity: Raised["severity"], title: string, message: string, page = "/health"): Raised => ({ branchId: r.id, kind, key: `${kind}:${r.id}`, severity, title: `${r.name}: ${title}`, message, href: `${HREF}${page}` });
      const found: Raised[] = [];
      // At night nobody is at work, and silence then means nothing.
      if (r.hub && r.hubOnline === false && r.state !== "LOCAL" && !r.why.includes("not reported yet")) found.push(alert("HUB", "urgent", "Local Hub disconnected", r.why));
      else if (!r.hub && r.stale && r.onShift > 0) found.push(alert("OFFLINE", "warning", "no contact", `${r.onShift} on shift, but ${r.why.charAt(0).toLowerCase()}${r.why.slice(1)}`));
      if (r.conflicts > 0) found.push(alert("CONFLICT", "urgent", "sales need a decision", `${r.conflicts} offline ${r.conflicts === 1 ? "sale or change waits" : "sales or changes wait"} for a decision in that branch.`));
      if (r.hub && r.hub.pending >= limits.waitingOperations) found.push(alert("PENDING", "warning", "many operations waiting", `${r.hub.pending} operations had not been sent when the Hub last reported.`));
      if (r.outOfStock >= 3) found.push(alert("STOCK", "warning", "stock shortage", `${r.outOfStock} ingredients have run out.`, "/warehouse"));
      return found;
    }),
    ...late.map((t): Raised => ({ branchId: t.toId, kind: "TRANSFER", key: `TRANSFER:${t.id}`, severity: t.status === "DISPUTED" ? "urgent" : "warning", title: `Transfer ${t.number}: ${t.status === "DISPUTED" ? "a difference is open" : "not received yet"}`, message: t.status === "DISPUTED" ? `${nameOf(t.toId)} reported missing or damaged goods.` : `It left more than two days ago for ${nameOf(t.toId)}.`, href: `${HREF}/transfers` })),
    ...complaints.filter((c) => c.complaints >= 5 && c.complaints > c.orders * 0.05).map((c): Raised => ({ branchId: c.id, kind: "COMPLAINTS", key: `COMPLAINTS:${c.id}`, severity: "warning", title: `${nameOf(c.id)}: many complaints`, message: `${c.complaints} complaints for ${c.orders} orders in seven days.`, href: `${HREF}/comparison?tab=complaints` })),
    ...kitchen.filter((k) => k.orders >= 5 && k.minutes > 35).map((k): Raised => ({ branchId: k.id, kind: "KITCHEN", key: `KITCHEN:${k.id}`, severity: "warning", title: `${nameOf(k.id)}: slow kitchen`, message: `Orders took ${Math.round(k.minutes)} minutes on average in the last 24 hours.`, href: `${HREF}/comparison` })),
  ];
}

/** Raises what is new, keeps what is still open as it is, and ends what is over. */
export async function checkOrganization(organizationId: string, now = new Date()) {
  const organization = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { settings: true } });
  const { health } = parseOrganizationSettings(organization.settings);
  const found = health.alerts ? await situations(organizationId, await readBranches(organizationId), health, now) : [];
  const keys = found.map((f) => f.key);
  const known = await prisma.organizationAlert.findMany({ where: { organizationId, OR: [{ dedupeKey: { in: keys } }, { endedAt: null }] }, select: { id: true, dedupeKey: true, endedAt: true, message: true } });
  const byKey = new Map(known.map((k) => [k.dedupeKey, k]));
  await prisma.organizationAlert.updateMany({ where: { organizationId, endedAt: null, dedupeKey: { notIn: keys } }, data: { endedAt: now } });
  const { count: raised } = await prisma.organizationAlert.createMany({ data: found.filter((f) => !byKey.has(f.key)).map(({ key, ...f }) => ({ ...f, organizationId, dedupeKey: key })), skipDuplicates: true });
  await Promise.all(found.flatMap(({ key, severity, title, message }) => {
    const row = byKey.get(key);
    if (!row || (!row.endedAt && row.message === message)) return [];
    // The same trouble after it was over is news again.
    return [prisma.organizationAlert.update({ where: { id: row.id }, data: { severity, title, message, ...(row.endedAt && { endedAt: null, seenAt: null, seenBy: null, createdAt: now }) } })];
  }));
  return raised;
}

export async function checkHealth() {
  const organizations = await prisma.$queryRaw<{ id: string }[]>`SELECT "organizationId" AS id FROM "Branch" GROUP BY 1 HAVING COUNT(*) > 1`;
  let raised = 0;
  for (const organization of organizations) raised += await checkOrganization(organization.id);
  return raised;
}

export async function openAlerts(actor: OrgActor, branches: OrgBranch[]) {
  const ids = branches.map((b) => b.id);
  const names = new Map(actor.branches.map((b) => [b.id, b.name]));
  const [own, business] = await Promise.all([
    prisma.organizationAlert.findMany({ where: { organizationId: actor.organization.id, endedAt: null, branchId: { in: ids } }, orderBy: [{ severity: "asc" }, { createdAt: "desc" }], take: 100 }),
    // Refunds, cancellations, expenses and drawers are watched in each branch already. They are shown here, not raised twice.
    (await analyticsReady()) && actor.can("org.profit")
      ? prisma.businessAlert.findMany({ where: { restaurantId: { in: actor.where("org.profit").filter((b) => ids.includes(b.id)).map((b) => b.id) }, status: { in: ["OPEN", "INVESTIGATING"] }, rule: { in: ["REFUNDS", "CANCELLATIONS", "EXPENSES", "DRAWER", "SALES_DROP"] } }, orderBy: { day: "desc" }, take: 50 })
      : [],
  ]);
  return [
    ...own.map((a) => ({ id: a.id, kind: a.kind, severity: a.severity, title: a.title, message: a.message, href: a.href, branch: a.branchId ? names.get(a.branchId) ?? null : null, branchId: a.branchId, at: a.createdAt, seenBy: a.seenBy, mayAnswer: true })),
    ...business.map((a) => ({ id: a.id, kind: a.rule, severity: a.severity === "SERIOUS" ? "urgent" : "warning", title: `${names.get(a.restaurantId)}: ${a.title}`, message: a.explanation, href: null, branch: names.get(a.restaurantId) ?? null, branchId: a.restaurantId, at: a.createdAt, seenBy: null, mayAnswer: false })),
  ];
}

function assertMayAnswer(actor: OrgActor) {
  if (!actor.mayChange("org.health")) throw new ForbiddenError("Your role can look at everything here, but not change it.");
}

const limitsSchema = z.object({ quietMinutes: z.coerce.number().int().min(5).max(1440), waitingOperations: z.coerce.number().int().min(1).max(1000), alerts: z.boolean() });

async function saveLimits(actor: OrgActor, health: OrganizationSettings["health"]) {
  requireEverywhere(actor, "org.health");
  await prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ settings: unknown }[]>`SELECT settings FROM "Organization" WHERE id = ${actor.organization.id} FOR UPDATE`;
    await tx.organization.update({ where: { id: actor.organization.id }, data: { settings: { ...parseOrganizationSettings(row.settings), health } as unknown as Prisma.InputJsonValue } });
    await logOrganization(tx, actor, { kind: "HEALTH", action: "Changed when branch alerts are raised", details: { before: actor.organization.settings.health, after: health } });
  });
}

export const healthResource = {
  any: ["org.health"],
  read: async (actor) => {
    const branches = actor.where("org.health");
    const limits = actor.organization.settings.health;
    const [rows, alerts] = await Promise.all([branchHealth(branches, limits), openAlerts(actor, branches)]);
    return { now: new Date(), states: HEALTH, limits, mayConfigure: actor.canEverywhere("org.health"), rows, alerts };
  },
  actions: {
    seen: orgAction(["org.health"], z.object({ id }), async (actor, input) => {
      assertMayAnswer(actor);
      const { count } = await prisma.organizationAlert.updateMany({ where: { id: input.id, organizationId: actor.organization.id, branchId: { in: actor.where("org.health").map((b) => b.id) }, seenAt: null }, data: { seenAt: new Date(), seenBy: actor.name } });
      if (!count) throw new NotFoundError("This alert was answered already.");
    }),
    check: orgAction(["org.health"], z.object({}), async (actor) => {
      assertMayAnswer(actor);
      return { raised: await checkOrganization(actor.organization.id) };
    }),
    limits: orgAction(["org.health"], limitsSchema, saveLimits),
  },
} satisfies OrgResource;
