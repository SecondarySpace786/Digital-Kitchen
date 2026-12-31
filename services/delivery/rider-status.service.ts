import "server-only";
import { RIDER_STATUS, TRAVELLING, type Leg } from "@/lib/delivery/stages";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { unassign } from "./dispatch.service";
import { activeJobs, lockDelivery, refreshRider, saveAt, type Actor } from "./job.service";
import { stopSharing } from "./location.service";
import { deliveryReady } from "./ready";
import { deliverySoon } from "./soon";

export const RIDER_CHOICES = ["AVAILABLE", "ON_BREAK", "UNAVAILABLE", "OFFLINE"] as const;
export type RiderChoice = (typeof RIDER_CHOICES)[number];

const onRoad = (jobs: { leg: string }[]) => jobs.some((j) => [...TRAVELLING, "FAILED", "RETURNING"].includes(j.leg as Leg));

/** What a rider, or a manager for them, chooses. Everything else follows from the work they have. */
export async function chooseStatus(restaurantId: string, riderId: string, status: RiderChoice) {
  await saveAt(async (tx) => {
    const profile = await tx.riderProfile.findFirst({ where: { riderId, restaurantId }, select: { userId: true } });
    if (!profile) throw new ConflictError("Rider not found.");
    const jobs = await activeJobs(tx, riderId);
    if (status !== "AVAILABLE" && onRoad(jobs)) throw new ConflictError("Finish the delivery on the road first.");
    if (status === "OFFLINE" && jobs.length) throw new ConflictError("Hand back or finish the open deliveries first.");
    if (status === "AVAILABLE" && profile.userId && !(await tx.staffShift.count({ where: { userId: profile.userId, clockOutAt: null } }))) {
      throw new ConflictError("Start the shift first, then the rider can take deliveries.");
    }
    await tx.riderProfile.update({ where: { riderId }, data: { status, statusSince: new Date() } });
    await refreshRider(tx, riderId);
  });
  if (status === "OFFLINE" || status === "UNAVAILABLE") await stopSharing(riderId);
  deliverySoon(restaurantId);
}

const riderOf = (userId: string) => prisma.riderProfile.findUnique({ where: { userId }, select: { riderId: true, restaurantId: true } });

/** Clocking in makes a rider available. */
export async function shiftStarted(userId: string) {
  const rider = (await deliveryReady()) ? await riderOf(userId) : null;
  if (rider) await chooseStatus(rider.restaurantId, rider.riderId, "AVAILABLE");
}

/** Nobody clocks out with a customer's food on their bike. */
export async function assertShiftMayEnd(userId: string) {
  const rider = (await deliveryReady()) ? await riderOf(userId) : null;
  if (rider && (await activeJobs(prisma, rider.riderId)).length) throw new ConflictError("You still have open deliveries. Finish them or ask a manager to give them to someone else.");
}

export async function shiftEnded(userId: string) {
  const rider = (await deliveryReady()) ? await riderOf(userId) : null;
  if (rider) await chooseStatus(rider.restaurantId, rider.riderId, "OFFLINE");
}

/** Signing out ends location sharing at once, whatever else is going on. */
export async function signedOut(userId: string) {
  const rider = (await deliveryReady()) ? await riderOf(userId) : null;
  if (rider) await stopSharing(rider.riderId);
}

/** Before a rider is switched off: waiting orders go back to the dispatcher, food on the road blocks it. */
export async function releaseRider(restaurantId: string, riderId: string, actor: Actor) {
  const jobs = await activeJobs(prisma, riderId);
  if (onRoad(jobs)) throw new ConflictError("This rider still has a delivery on the road. Finish or return it first.");
  for (const { deliveryId } of jobs) {
    await saveAt(async (tx) => {
      const d = await lockDelivery(tx, restaurantId, deliveryId);
      if (d.riderId !== riderId) return;
      if (d.job.leg !== "WAITING") throw new ConflictError("This rider just left with a delivery. Finish it first.");
      await unassign(tx, d, "REPLACED", actor, `${d.rider?.name ?? "Rider"} was switched off`);
    });
  }
  await stopSharing(riderId);
  await prisma.riderProfile.updateMany({ where: { riderId }, data: { status: "OFFLINE", statusSince: new Date() } });
  await prisma.deliveryRider.update({ where: { id: riderId }, data: { availability: "OFFLINE", isActive: false } });
  deliverySoon(restaurantId);
  return jobs.length;
}

export const statusLabel = (status: string) => RIDER_STATUS[status as keyof typeof RIDER_STATUS] ?? status;
