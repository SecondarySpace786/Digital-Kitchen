import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { UserRole } from "@prisma/client";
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
import { staffOf } from "@/services/organization/access.service";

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
  customRole: { select: { permissions: true, scope: true, isActive: true } },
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

/** Everyone who may sign in to this restaurant, with what they may do now. */
export async function listStaffAccess(restaurantId: string) {
  const staff = await prisma.user.findMany({ where: { ...(await staffOf(restaurantId)), isActive: true, mustChangeCredential: false, role: { not: "SUPER_ADMIN" } }, select: staffSelect, orderBy: { name: "asc" }, take: 300 });
  return staff.map((person) => ({ id: person.id, name: person.name, access: toAccess(person) }));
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
  const staff = await prisma.user.findFirst({
    where: { id: value, ...(await staffOf(restaurantId)) },
    select: staffSelect,
  });
  if (!staff || isOwner(staff.role)) return null;
  return {
    userId: staff.id,
    access: toAccess(staff),
    label: `${staff.name} (${ROLE_LABELS[staff.role]})`,
  };
}
