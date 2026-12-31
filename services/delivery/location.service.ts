import "server-only";
import { z } from "zod";
import { straightKm } from "@/lib/delivery/geo";
import { canTakeWork, TRAVELLING } from "@/lib/delivery/stages";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { readRules } from "./config.service";
import { refreshEta } from "./job.service";
import type { RiderSelf } from "./rider-identity.service";
import { deliverySoon } from "./soon";

export const positionInput = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000).nullable().default(null),
  heading: z.number().min(0).max(360).nullable().default(null),
  speed: z.number().min(0).max(200).nullable().default(null),
  /** When the phone took the reading. */
  at: z.coerce.date(),
});

const MAX_AGE_MS = 5 * 60_000;
const MAX_AHEAD_MS = 60_000;
const VAGUE_METRES = 2_000;
/** A trail point is kept only after real movement, so waiting at a light does not fill the table. */
const TRAIL_KM = 0.05;

/** Whether this rider may share a position now: on duty and signed in, or still carrying food. */
async function mayShare(rider: RiderSelf) {
  const [profile, shift, carrying] = await Promise.all([
    prisma.riderProfile.findUnique({ where: { riderId: rider.id }, select: { status: true, sharingSince: true } }),
    prisma.staffShift.count({ where: { userId: rider.userId, clockOutAt: null } }),
    prisma.delivery.findMany({ where: { riderId: rider.id, job: { leg: { in: [...TRAVELLING, "RETURNING"] }, closedAt: null } }, select: { id: true } }),
  ]);
  const onDuty = shift > 0 && canTakeWork(profile?.status ?? "OFFLINE");
  return { allowed: onDuty || carrying.length > 0, sharing: !!profile?.sharingSince, carrying: carrying.map((c) => c.id) };
}

/** Saves the newest position of a rider. Older or impossible readings are ignored, not stored. */
export async function recordPosition(rider: RiderSelf, input: z.infer<typeof positionInput>, source: "DEVICE" | "DEMO" = "DEVICE") {
  const { allowed, sharing, carrying } = await mayShare(rider);
  if (!allowed) {
    await stopSharing(rider.id);
    throw new ConflictError("Your location is not needed now, so sharing has stopped.");
  }
  const now = Date.now();
  const age = now - input.at.getTime();
  if (age > MAX_AGE_MS || age < -MAX_AHEAD_MS) return { saved: false, why: "OLD" as const };
  if ((input.accuracy ?? 0) > VAGUE_METRES) return { saved: false, why: "VAGUE" as const };

  const recordedAt = new Date(Math.min(input.at.getTime(), now));
  const data = { lat: input.lat, lng: input.lng, accuracy: input.accuracy, heading: input.heading, speed: input.speed, source, recordedAt, receivedAt: new Date() };
  // A reading that arrives late must not move the marker backwards.
  const { count } = await prisma.riderLocation.updateMany({ where: { riderId: rider.id, recordedAt: { lt: recordedAt } }, data });
  if (!count) {
    const { count: created } = await prisma.riderLocation.createMany({ data: [{ ...data, riderId: rider.id, restaurantId: rider.restaurantId }], skipDuplicates: true });
    if (!created) return { saved: false, why: "OLD" as const };
  }
  if (!sharing) await prisma.riderProfile.updateMany({ where: { riderId: rider.id, sharingSince: null }, data: { sharingSince: new Date() } });

  const travelling = await prisma.deliveryJob.findMany({ where: { deliveryId: { in: carrying }, leg: { in: ["ON_THE_WAY", "ARRIVING"] } }, select: { deliveryId: true } });
  if (travelling.length) {
    const rules = await readRules(rider.restaurantId);
    for (const { deliveryId } of travelling) {
      const last = await prisma.deliveryTrackPoint.findFirst({ where: { deliveryId }, orderBy: { at: "desc" } });
      if (!last || straightKm(last, input) >= TRAIL_KM) await prisma.deliveryTrackPoint.create({ data: { restaurantId: rider.restaurantId, deliveryId, riderId: rider.id, lat: input.lat, lng: input.lng, at: recordedAt } });
      await refreshEta(deliveryId, rules);
    }
  }
  deliverySoon(rider.restaurantId, { gentle: true });
  return { saved: true as const };
}

/** Forgets where a rider is. Used at sign-out, at the end of a shift and when they turn sharing off. */
export async function stopSharing(riderId: string) {
  await prisma.$transaction([
    prisma.riderLocation.deleteMany({ where: { riderId } }),
    prisma.riderProfile.updateMany({ where: { riderId, NOT: { sharingSince: null } }, data: { sharingSince: null } }),
  ]);
}

/** Removes trails and forgotten positions once they are older than the restaurant wants to keep them. */
export async function purgePositions(restaurantId: string, keepDays: number) {
  const [trail, spots] = await Promise.all([
    prisma.deliveryTrackPoint.deleteMany({ where: { restaurantId, at: { lt: new Date(Date.now() - keepDays * 86_400_000) } } }),
    prisma.riderLocation.deleteMany({ where: { restaurantId, recordedAt: { lt: new Date(Date.now() - 86_400_000) } } }),
  ]);
  return trail.count + spots.count;
}
