import "server-only";
import type { Prisma } from "@prisma/client";
import { parseWorkProfile } from "@/lib/employee";
import { ForbiddenError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";

type Tx = Prisma.TransactionClient;

/** Gives riders from before this update a profile, and links it to their staff account. */
export async function adoptRiders(restaurantId: string, db: Tx = prisma) {
  const riders = await db.deliveryRider.findMany({ where: { restaurantId, profile: null }, select: { id: true, riderCode: true, availability: true } });
  if (!riders.length) return;
  const users = await db.user.findMany({ where: { restaurantId, role: "RIDER", riderProfile: null }, select: { id: true, workProfile: true, employeeCode: true, shifts: { where: { clockOutAt: null }, select: { id: true }, take: 1 } } });
  const free = new Map(users.map((u) => [parseWorkProfile(u.workProfile).riderCode ?? u.employeeCode, u]));
  // Someone who signs in is on duty only during a shift.
  const offDuty = (r: (typeof riders)[number]) => r.availability === "OFFLINE" || free.get(r.riderCode)?.shifts.length === 0;
  await db.riderProfile.createMany({
    skipDuplicates: true,
    data: riders.map((r) => ({ restaurantId, riderId: r.id, userId: free.get(r.riderCode)?.id ?? null, status: offDuty(r) ? "OFFLINE" : "AVAILABLE" })),
  });
}

export interface RiderSelf { id: string; name: string; restaurantId: string; userId: string; actor: { id: string; name: string; riderId: string } }

/** The rider behind a signed-in staff account. Never taken from the request. */
export async function requireRider(viewer: TenantSession & { restaurantId: string }): Promise<RiderSelf> {
  const { restaurantId, userId } = viewer;
  const find = () => prisma.riderProfile.findFirst({ where: { restaurantId, userId, rider: { isActive: true } }, select: { rider: { select: { id: true, name: true } } } });
  let found = await find();
  if (!found) {
    await adoptRiders(restaurantId);
    found = await find();
  }
  if (!found) throw new ForbiddenError("Your account is not linked to a rider yet. Ask a manager to open Delivery, Riders and link it.");
  return { ...found.rider, restaurantId, userId, actor: { id: userId, name: found.rider.name, riderId: found.rider.id } };
}
