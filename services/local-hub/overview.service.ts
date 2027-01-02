import "server-only";
import type { HubHealth } from "@/lib/local-hub/cloud-protocol";
import { HUB_RELEASE } from "@/lib/local-hub/release";
import { prisma } from "@/lib/prisma";
import { isSupervisor } from "@/services/pos/context";
import { passFor, type HubManager } from "./identity.service";
import { DEFAULT_OUTAGE, delayedOrders, isHubOnline, outageSettings } from "./outage.service";
import { localHubReady } from "./ready";

/** What a signed-in device needs to find the Hub and say who is using it. */
export async function connectionFor(viewer: HubManager) {
  if (!(await localHubReady())) return { ready: false as const, hub: null };
  const hub = await prisma.localHub.findUnique({ where: { activeFor: viewer.restaurantId } });
  if (!hub) return { ready: true as const, hub: null };
  return {
    ready: true as const,
    hub: { id: hub.id, restaurantId: hub.restaurantId, name: hub.name, addresses: hub.addresses, port: hub.port, fingerprint: hub.fingerprint, version: hub.version, online: isHubOnline(hub), ...(viewer.previewLabel ? { pass: null, until: 0 } : passFor(hub, viewer.userId)) },
  };
}
export type HubConnection = NonNullable<Awaited<ReturnType<typeof connectionFor>>["hub"]>;

/** Everything Settings shows about the Hub that the cloud knows by itself. */
export async function hubOverview(manager: HubManager) {
  if (!(await localHubReady())) return { ready: false as const };
  const { restaurantId } = manager;
  const hub = await prisma.localHub.findUnique({ where: { activeFor: restaurantId } });
  const [devices, operations, sales, counts, events, settings] = await Promise.all([
    hub ? prisma.localHubDevice.findMany({ where: { hubId: hub.id }, orderBy: { registeredAt: "asc" } }) : [],
    prisma.localHubOperation.findMany({ where: { restaurantId, kind: { not: "sale" } }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.localHubOperation.findMany({ where: { restaurantId, status: "REVIEW" }, orderBy: { createdAt: "asc" }, take: 100 }),
    prisma.localHubOperation.groupBy({ by: ["status"], where: { restaurantId }, _count: true }),
    prisma.localHubEvent.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: 40 }),
    outageSettings(restaurantId),
  ]);
  const show = (o: (typeof operations)[number]) => ({ id: o.id, kind: o.kind, status: o.status, by: o.userName, at: o.happenedAt.toISOString(), syncedAt: o.createdAt.toISOString(), problem: o.problem, message: o.message, decidedBy: o.decidedByName });
  return {
    ready: true as const,
    now: new Date().toISOString(),
    hub: hub && {
      id: hub.id, name: hub.name, version: hub.version, addresses: hub.addresses, port: hub.port, fingerprint: hub.fingerprint, online: isHubOnline(hub), lastSeenAt: hub.lastSeenAt?.toISOString() ?? null, pairedBy: hub.pairedByName, pairedAt: hub.createdAt.toISOString(), health: hub.health as HubHealth | null,
    },
    devices: devices.map((d) => ({ id: d.id, name: d.name, type: d.type, role: d.role, userId: d.userId, userName: d.userName, status: d.revokedAt ? "REVOKED" : d.status, online: d.online, appVersion: d.appVersion, registeredAt: d.registeredAt.toISOString(), lastSeenAt: d.lastSeenAt?.toISOString() ?? null })),
    operations: operations.map(show),
    review: sales.map((o) => {
      const sale = o.kind === "sale" ? (o.details as { operation?: { localReference: string; total: number; takenByName: string; sale: { tenders: { amount: number }[]; tip: number; draft: { items: unknown[] } | null } } }).operation : undefined;
      return { ...show(o), sale: sale ? { localReference: sale.localReference, total: sale.total, cash: Math.round((sale.sale.tenders.reduce((a, t) => a + t.amount, 0) + sale.sale.tip) * 100) / 100, hasOrder: !!sale.sale.draft } : null };
    }),
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Record<string, number>,
    events: events.map((e) => ({ id: e.id, kind: e.kind, message: e.message, by: e.byName, startedAt: e.startedAt.toISOString(), endedAt: e.endedAt?.toISOString() ?? null })),
    delayed: hub ? await delayedOrders(restaurantId, settings.outageMinutes) : [],
    settings: settings ?? DEFAULT_OUTAGE,
    release: HUB_RELEASE,
    supervisor: isSupervisor(manager),
  };
}
export type HubOverview = Extract<Awaited<ReturnType<typeof hubOverview>>, { ready: true }>;
