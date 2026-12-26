import bcrypt from "bcryptjs";
import { recordStaffActivitySafe } from "@/lib/activity";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { canManageStaff, isOwner } from "@/lib/access";
import { Prisma } from "@prisma/client";
import type { TenantSession } from "@/types";
import type {
  CreateStaffInput,
  UpdateStaffInput,
} from "@/lib/validations/restaurant";

export async function listStaffMembers(restaurantId: string) {
  return prisma.user.findMany({
    where: { restaurantId },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      phone: true,
      isActive: true,
      customRoleId: true,
      permissionOverrides: true,
      employeeCode: true,
      assignedStationId: true,
      assignedStation: {
        select: { id: true, name: true, code: true },
      },
      lastLoginAt: true,
      createdAt: true,
    },
  });
}

type Actor = TenantSession & { restaurantId: string };

function assertMayManage(actor: Actor, ...roles: Parameters<typeof canManageStaff>[1][]) {
  if (!canManageStaff(actor.role, ...roles)) {
    throw new ForbiddenError("Only the owner can manage owners and managers.");
  }
}

/** A custom role decides the base role, so the two can never disagree. */
async function findCustomRole(restaurantId: string, id: string) {
  const role = await prisma.customRole.findFirst({
    where: { id, restaurantId, isActive: true },
    select: { id: true, baseRole: true },
  });
  if (!role) throw new NotFoundError("Selected custom role not found.");
  if (isOwner(role.baseRole)) throw new ForbiddenError("Custom roles cannot grant ownership.");
  return role;
}

export async function createStaffMember(actor: Actor, input: CreateStaffInput) {
  const { restaurantId, userId: actorUserId } = actor;
  const customRole = input.customRoleId
    ? await findCustomRole(restaurantId, input.customRoleId)
    : null;
  if (customRole && !isOwner(actor.role)) {
    throw new ForbiddenError("Only the owner can assign custom roles.");
  }
  const role = customRole?.baseRole ?? input.role;
  assertMayManage(actor, role);

  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError("An account with this email already exists.", {
      email: ["This email is already registered."],
    });
  }

  if (input.assignedStationId) {
    const station = await prisma.kitchenStation.findFirst({
      where: { id: input.assignedStationId, restaurantId },
      select: { id: true },
    });
    if (!station) {
      throw new NotFoundError("Selected kitchen station not found.");
    }
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  return prisma.$transaction(async (tx) => {
    const member = await tx.user.create({
      data: {
        restaurantId,
        name: input.name,
        email: input.email,
        passwordHash,
        role,
        customRoleId: customRole?.id ?? null,
        phone: input.phone || null,
        assignedStationId:
          role === "KITCHEN" ? input.assignedStationId || null : null,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        assignedStationId: true,
        assignedStation: {
          select: { id: true, name: true, code: true },
        },
        lastLoginAt: true,
        createdAt: true,
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: actorUserId,
      action: `Added ${member.role.toLowerCase()} "${member.name}"`,
      entityType: "User",
      entityId: member.id,
    });

    return member;
  });
}

export async function updateStaffMember(
  actor: Actor,
  targetUserId: string,
  input: UpdateStaffInput
) {
  const { restaurantId, userId: actorUserId } = actor;
  const target = await prisma.user.findFirst({
    where: { id: targetUserId, restaurantId },
  });
  if (!target) {
    throw new NotFoundError("Staff member not found.");
  }

  const customRole = input.customRoleId
    ? await findCustomRole(restaurantId, input.customRoleId)
    : null;
  const role = customRole?.baseRole ?? input.role ?? target.role;
  assertMayManage(actor, target.role, role);

  const changesAccess =
    input.customRoleId !== undefined || input.permissionOverrides !== undefined;
  if (changesAccess && !isOwner(actor.role)) {
    throw new ForbiddenError("Only the owner can change permissions.");
  }

  if (target.role === "OWNER") {
    const activeOwners = await prisma.user.count({
      where: { restaurantId, role: "OWNER", isActive: true },
    });
    const demotingOwner = role !== "OWNER";
    const disablingOwner = input.isActive === false;
    if ((demotingOwner || disablingOwner) && activeOwners <= 1) {
      throw new AppError(
        "The restaurant must keep at least one active owner.",
        400,
        "LAST_OWNER_PROTECTED"
      );
    }
  }

  if (input.assignedStationId) {
    const station = await prisma.kitchenStation.findFirst({
      where: { id: input.assignedStationId, restaurantId },
      select: { id: true },
    });
    if (!station) {
      throw new NotFoundError("Selected kitchen station not found.");
    }
  }

  if (input.employeeCode) {
    const taken = await prisma.user.findFirst({
      where: { restaurantId, employeeCode: input.employeeCode, id: { not: targetUserId } },
      select: { name: true },
    });
    if (taken) {
      throw new ConflictError(`${taken.name} already uses the ID "${input.employeeCode}".`);
    }
  }

  // Tables must not stay with someone who can no longer serve them.
  const releasesTables = input.isActive === false || (role !== "WAITER" && role !== target.role);

  return prisma.$transaction(async (tx) => {
    const member = await tx.user.update({
      where: { id: targetUserId },
      data: {
        name: input.name,
        role,
        phone: input.phone === undefined ? undefined : input.phone || null,
        assignedStationId:
          input.assignedStationId === undefined ? undefined : input.assignedStationId || null,
        isActive: input.isActive,
        customRoleId:
          input.customRoleId === undefined
            ? role === target.role ? undefined : null
            : input.customRoleId || null,
        employeeCode: input.employeeCode === undefined ? undefined : input.employeeCode || null,
        assignedZone: input.assignedZone === undefined ? undefined : input.assignedZone || null,
        permissionOverrides:
          input.permissionOverrides === undefined
            ? undefined
            : (input.permissionOverrides ?? Prisma.DbNull),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        assignedStationId: true,
        assignedStation: {
          select: { id: true, name: true, code: true },
        },
        lastLoginAt: true,
        createdAt: true,
      },
    });

    const released = releasesTables
      ? await tx.table.updateMany({
          where: { restaurantId, assignedWaiterId: targetUserId },
          data: { assignedWaiterId: null },
        })
      : { count: 0 };

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: actorUserId,
      action: released.count
        ? `Updated staff member "${member.name}" and unassigned ${released.count} table(s)`
        : `Updated staff member "${member.name}"`,
      entityType: "User",
      entityId: member.id,
    });

    return member;
  });
}

export async function deleteStaffMember(actor: Actor, targetUserId: string) {
  const target = await prisma.user.findFirst({
    where: { id: targetUserId, restaurantId: actor.restaurantId },
    select: { role: true },
  });
  if (!target) {
    throw new NotFoundError("Staff member not found.");
  }
  if (target.role === "OWNER") {
    throw new ForbiddenError("Owner account cannot be deleted.");
  }
  assertMayManage(actor, target.role);
  await prisma.user.delete({ where: { id: targetUserId } });
}

/** Makes `tableIds` exactly the tables this waiter is responsible for. */
export async function assignTables(actor: Actor, waiterId: string, tableIds: string[]) {
  const { restaurantId } = actor;
  const waiter = await prisma.user.findFirst({
    where: { id: waiterId, restaurantId, isActive: true, role: "WAITER" },
    select: { name: true },
  });
  if (!waiter) throw new NotFoundError("Active waiter not found.");

  await prisma.$transaction(async (tx) => {
    await tx.table.updateMany({
      where: { restaurantId, assignedWaiterId: waiterId, id: { notIn: tableIds } },
      data: { assignedWaiterId: null },
    });
    await tx.table.updateMany({
      where: { restaurantId, isActive: true, id: { in: tableIds } },
      data: { assignedWaiterId: waiterId },
    });
    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: actor.userId,
      action: `Assigned ${tableIds.length} table(s) to ${waiter.name}`,
      entityType: "User",
      entityId: waiterId,
    });
  });
}

/** Everything the Team screen needs beyond the staff directory. */
export async function getTeamOptions(restaurantId: string) {
  const [roles, tables, riders] = await Promise.all([
    prisma.customRole.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, baseRole: true, scope: true, permissions: true },
    }),
    prisma.table.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { number: "asc" },
      select: { id: true, number: true, zone: true, assignedWaiterId: true, assignedWaiter: { select: { name: true } } },
    }),
    prisma.deliveryRider.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { name: "asc" },
      select: { riderCode: true, name: true },
    }),
  ]);

  return {
    roles,
    riders,
    tables: tables.map(({ assignedWaiter, ...table }) => ({
      ...table,
      assignedWaiterName: assignedWaiter?.name ?? null,
    })),
  };
}
