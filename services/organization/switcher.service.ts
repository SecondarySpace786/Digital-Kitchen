import "server-only";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";
import { reachableBranches } from "./access.service";
import { organizationReady } from "./ready";

const HUB_QUIET_MS = 3 * 60_000;
/** A simulated demo Hub is read at the moment it was made up. A real Hub cannot send that field. */
export const clockOf = (health: unknown, now = new Date()) => {
  const simulatedAt = (health as { simulatedAt?: string } | null)?.simulatedAt;
  return simulatedAt ? new Date(simulatedAt) : now;
};

/** The branches somebody may open, with what is known about each. */
export async function switchableBranches(session: TenantSession, homeId: string | null) {
  if (session.previewLabel || !(await organizationReady())) return [];
  const rows = await reachableBranches(session.userId, homeId);
  const hubs = rows.length
    ? await prisma.localHub.findMany({ where: { activeFor: { in: rows.map((r) => r.restaurantId) } }, select: { restaurantId: true, lastSeenAt: true, health: true } }).catch(() => [])
    : [];
  return rows.map((row) => {
    const hub = hubs.find((h) => h.restaurantId === row.restaurantId);
    return {
      id: row.restaurantId, name: row.restaurant.name, code: row.code, city: row.city, kind: row.kind, status: row.status, isMain: row.isMain,
      organizationId: row.organizationId, organization: row.organization.name,
      hub: !hub ? "NONE" as const : hub.lastSeenAt && clockOf(hub.health).getTime() - hub.lastSeenAt.getTime() < HUB_QUIET_MS ? "ONLINE" as const : "QUIET" as const,
    };
  });
}

export type SwitchBranch = Awaited<ReturnType<typeof switchableBranches>>[number];
