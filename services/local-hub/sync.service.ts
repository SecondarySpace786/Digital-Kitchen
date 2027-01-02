import "server-only";
import type { LocalHub, Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { SyncInput, SyncResult } from "@/lib/local-hub/cloud-protocol";
import { prisma } from "@/lib/prisma";
import { HUB_RELEASE } from "@/lib/local-hub/release";
import { applyOperations } from "./operations.service";
import { assertOnlyInstance } from "./identity.service";
import { recordContact } from "./outage.service";
import { liveSnapshot, setupSnapshot } from "./snapshot.service";

async function noteDevices(hub: Pick<LocalHub, "id" | "restaurantId">, devices: NonNullable<SyncInput["devices"]>) {
  const known = new Map((await prisma.localHubDevice.findMany({ where: { hubId: hub.id } })).map((d) => [d.id, d]));
  await prisma.$transaction(devices.flatMap(({ id, registeredAt, lastSeenAt, ...d }) => {
    const before = known.get(id);
    const row = { ...d, registeredAt: new Date(registeredAt), lastSeenAt: lastSeenAt ? new Date(lastSeenAt) : null };
    if (!before) return [prisma.localHubDevice.create({ data: { ...row, id, hubId: hub.id, restaurantId: hub.restaurantId } })];
    const same = (Object.keys(row) as (keyof typeof row)[]).every((k) => String(before[k] instanceof Date ? (before[k] as Date).getTime() : before[k]) === String(row[k] instanceof Date ? (row[k] as Date).getTime() : row[k]));
    return same ? [] : [prisma.localHubDevice.update({ where: { hubId_id: { hubId: hub.id, id } }, data: row })];
  }));
}

/** One exchange: first what happened in the restaurant, then how everything stands now. */
export async function syncHub(hub: LocalHub, input: SyncInput, now = new Date()): Promise<SyncResult> {
  assertOnlyInstance(hub, input.instanceId, now.getTime());
  const replaced = hub.activeFor === null;
  const replies = await applyOperations(hub, input.operations);
  // A replaced Hub may hand over what it still holds, and nothing more.
  if (replaced && !input.operations.length) throw new AppError("Another Local Hub took over for this restaurant.", 409, "REPLACED");
  if (!replaced) await recordContact(hub, input.name, now);

  const claimed = await prisma.localHub.updateMany({
    where: { id: hub.id, OR: [{ instanceId: input.instanceId }, { instanceId: hub.instanceId, lastSeenAt: hub.lastSeenAt }] },
    data: { instanceId: input.instanceId, lastSeenAt: now, version: input.version, name: input.name, addresses: input.addresses, port: input.port, health: input.health as unknown as Prisma.InputJsonValue },
  });
  if (!claimed.count) throw new AppError("Another computer is already working as this Hub. Stop it first.", 409, "COPY");
  if (input.devices) await noteDevices(hub, input.devices);

  const [{ live, closed }, setup, revoked] = await Promise.all([
    liveSnapshot(hub.restaurantId, input.known),
    setupSnapshot(hub.restaurantId),
    prisma.localHubDevice.findMany({ where: { hubId: hub.id, revokedAt: { not: null }, status: { not: "REVOKED" } }, select: { id: true } }),
  ]);
  return { now: now.toISOString(), replies, live, closed, setup: setup.hash === input.setupHash ? null : setup, revoked: revoked.map((d) => d.id), latestVersion: HUB_RELEASE.version };
}
