import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { Prisma, UserRole } from "@prisma/client";
import { defaultScope, isOwner } from "@/lib/access";
import { parseWorkProfile } from "@/lib/employee";
import { PREVIEW_COOKIE } from "@/lib/preview";
import { prisma } from "@/lib/prisma";
import {
  resolveEffectivePermissions,
  ROLE_LABELS,
  type DataVisibilityScope,
  type PermissionMap,
} from "@/lib/rbac";
import type { StaffAccess } from "@/types";
import { seatsIn, staffOf } from "@/services/organization/access.service";

const staffSelect = {
  id: true,
  role: true,
  name: true,
  isActive: true,
  employeeCode: true,
  assignedZone: true,
  assignedStationId: true,
  permissionOverrides: true,
  workProfile: true,
  mustChangeCredential: true,
  sessionsRevokedAt: true,
  customRole: { select: { name: true, permissions: true, scope: true, isActive: true } },
  restaurant: { select: { id: true, slug: true, name: true, isActive: true } },
} as const;

const findStaff = (id: string) =>
  prisma.user.findUnique({ where: { id }, select: staffSelect });

type StaffRecord = NonNullable<Awaited<ReturnType<typeof findStaff>>>;

function toAccess(staff: StaffRecord): StaffAccess {
  const custom = staff.customRole?.isActive ? staff.customRole : null;
  const profile = parseWorkProfile(staff.workProfile);
  const stationIds = profile.stationIds.length
    ? profile.stationIds
    : staff.assignedStationId ? [staff.assignedStationId] : [];
  return {
    role: staff.role,
    permissions: resolveEffectivePermissions(
      staff.role,
      custom?.permissions as PermissionMap | undefined,
      staff.permissionOverrides as PermissionMap | null
    ),
    scope: (custom?.scope as DataVisibilityScope | undefined) ?? defaultScope(staff.role),
    employeeCode: staff.employeeCode,
    assignedZone: staff.assignedZone,
    assignedStationId: staff.assignedStationId,
    zones: profile.zones,
    stationIds,
    riderCode: profile.riderCode ?? staff.employeeCode,
  };
}

/** People who work in or oversee this branch, with the rights they have in it. The home branch of a person does not matter. */
export async function peopleIn(restaurantId: string, where: Prisma.UserWhereInput = {}, { floor = false } = {}) {
  const people = await prisma.user.findMany({
    where: { AND: [await staffOf(restaurantId, { floor }), where], isActive: true, role: { not: "SUPER_ADMIN" } },
    select: { ...staffSelect, email: true, phone: true }, orderBy: { name: "asc" }, take: 500,
  });
  const staff = people.map((person) => ({ ...person, access: toAccess(person) }));
  const seats = await seatsIn(restaurantId, staff);
  return staff.flatMap((person) => {
    const seat = seats.get(person.id);
    return seat ? [{ ...person, access: seat.access, readOnly: seat.readOnly, roleLabel: seat.roleLabel ?? person.customRole?.name ?? ROLE_LABELS[seat.access.role] }] : [];
  });
}

/** Everyone who may sign in to this restaurant and change something, with what they may do now. */
export async function listStaffAccess(restaurantId: string) {
  const people = await peopleIn(restaurantId, { mustChangeCredential: false });
  return people.filter((person) => !person.readOnly).map(({ id, name, access }) => ({ id, name, access }));
}

/** Access for a role with no particular employee behind it. */
export function roleAccess(role: UserRole): StaffAccess {
  return {
    role,
    permissions: resolveEffectivePermissions(role),
    scope: defaultScope(role),
    employeeCode: null,
    assignedZone: null,
    assignedStationId: null,
    zones: [],
    stationIds: [],
    riderCode: null,
  };
}

/** Reads access from the database, so role changes and deactivation apply at once. */
export const loadStaff = cache(async (userId: string) => {
  const staff = await findStaff(userId);
  if (!staff?.isActive) return null;
  return {
    id: staff.id,
    access: toAccess(staff),
    restaurant: staff.restaurant,
    mustChangeCredential: staff.mustChangeCredential,
    sessionsRevokedAt: staff.sessionsRevokedAt,
  };
});

export interface Preview {
  userId: string;
  access: StaffAccess;
  label: string;
}

/** The role or employee an owner is previewing, if any. */
export async function loadPreview(
  owner: { userId: string; role: UserRole },
  restaurantId: string
): Promise<Preview | null> {
  if (!isOwner(owner.role)) return null;
  const [kind, value] = (await cookies()).get(PREVIEW_COOKIE)?.value.split(":") ?? [];
  if (kind === "role" && value in ROLE_LABELS && !isOwner(value as UserRole)) {
    const role = value as UserRole;
    return { userId: owner.userId, access: roleAccess(role), label: ROLE_LABELS[role] };
  }
  if (kind !== "user") return null;
  const [staff] = await peopleIn(restaurantId, { id: value });
  if (!staff || isOwner(staff.access.role)) return null;
  return { userId: staff.id, access: staff.access, label: `${staff.name} (${staff.roleLabel})` };
}
