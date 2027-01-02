import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type UserRole } from "@prisma/client";
import { isOwner } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { contactEmail, nextEmployeeId, parseWorkProfile, placeholderEmail } from "@/lib/employee";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { forgetPerson } from "@/services/ai/conversations.service";
import type { CreateEmployeeInput, UpdateEmployeeInput } from "@/lib/validations/employee";
import { assertNotOwnPassword, credentialData, sendInvitation } from "@/services/credential.service";
import { assertMayManage, assertMayManageAccount, type Actor } from "@/lib/staff-guard";
import { peopleIn } from "@/lib/viewer";
import { deliveryReady } from "@/services/delivery/ready";

const memberSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  phone: true,
  avatarUrl: true,
  address: true,
  joinedAt: true,
  isActive: true,
  customRoleId: true,
  permissionOverrides: true,
  employeeCode: true,
  workProfile: true,
  assignedStationId: true,
  assignedStation: { select: { id: true, name: true, code: true } },
  assignedTables: { select: { id: true, number: true }, orderBy: { number: "asc" } },
  shifts: { where: { clockOutAt: null }, select: { id: true }, take: 1 },
  passwordHash: true,
  pinHash: true,
  mustChangeCredential: true,
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

type MemberRecord = Prisma.UserGetPayload<{ select: typeof memberSelect }>;

/** The shape sent to the browser: credential hashes become yes/no answers. */
function toMember({ passwordHash, pinHash, shifts, email, workProfile, ...member }: MemberRecord) {
  return {
    ...member,
    email,
    workProfile: parseWorkProfile(workProfile),
    hasPassword: passwordHash.startsWith("$2"),
    hasPin: !!pinHash,
    onShift: shifts.length > 0,
    joinedAt: member.joinedAt?.toISOString() ?? null,
    lockedUntil: member.lockedUntil?.toISOString() ?? null,
    lastLoginAt: member.lastLoginAt?.toISOString() ?? null,
    createdAt: member.createdAt.toISOString(),
  };
}

export type StaffMember = ReturnType<typeof toMember>;

export async function listStaffMembers(restaurantId: string) {
  const members = await prisma.user.findMany({
    where: { restaurantId },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: memberSelect,
  });
  return members.map(toMember);
}

export async function findMember(restaurantId: string, id: string) {
  const member = await prisma.user.findFirst({ where: { id, restaurantId }, select: memberSelect });
  if (!member) throw new NotFoundError("Staff member not found.");
  return toMember(member);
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

async function assertEmailFree(email: string, exceptId?: string) {
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, NOT: { id: exceptId ?? "" } },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError("An account with this email already exists.", {
      email: ["This email is already registered."],
    });
  }
}

async function assertStations(restaurantId: string, ids: string[]) {
  const found = await prisma.kitchenStation.count({ where: { restaurantId, id: { in: ids } } });
  if (found !== ids.length) throw new NotFoundError("Selected kitchen station not found.");
}

/**
 * Returns the delivery profile to link, creating one for "new". The code also opens
 * the public rider portal, so it must not be guessable.
 */
async function linkRider(
  restaurantId: string,
  riderCode: string,
  rider: { name: string; phone: string },
  exceptUserId?: string
) {
  if (riderCode === "new") {
    if (!rider.phone) throw new AppError("A rider needs a phone number.", 400);
    const code = `RDR-${randomBytes(6).toString("hex").toUpperCase()}`;
    await prisma.deliveryRider.create({ data: { restaurantId, riderCode: code, ...rider } });
    return code;
  }
  const profile = await prisma.deliveryRider.findFirst({ where: { restaurantId, riderCode } });
  if (!profile) throw new NotFoundError("Rider profile not found.");
  const others = await prisma.user.findMany({
    where: { restaurantId, role: "RIDER", NOT: { id: exceptUserId ?? "" } },
    select: { name: true, employeeCode: true, workProfile: true },
  });
  const holder = others.find(
    (u) => (parseWorkProfile(u.workProfile).riderCode ?? u.employeeCode) === riderCode
  );
  if (holder) throw new ConflictError(`${holder.name} already uses that rider profile.`);
  return riderCode;
}

/** Keeps the rider record in step with this account. */
async function followRider(restaurantId: string, userId: string, reactivate = false) {
  if (!(await deliveryReady())) return;
  const { syncRiderAccount } = await import("@/services/delivery/riders.service");
  await syncRiderAccount(restaurantId, userId);
  if (reactivate) await prisma.deliveryRider.updateMany({ where: { restaurantId, profile: { userId } }, data: { isActive: true } });
}

/** Gives a leaving rider's waiting orders back, and refuses while food is on the road. */
async function releaseRiderOf(actor: Actor, userId: string) {
  if (!(await deliveryReady())) return;
  const rider = await prisma.riderProfile.findUnique({ where: { userId }, select: { riderId: true } });
  if (!rider) return;
  const { releaseRider } = await import("@/services/delivery/rider-status.service");
  await releaseRider(actor.restaurantId, rider.riderId, { id: actor.userId, name: actor.name });
}

/** Makes `tableIds` exactly the tables this waiter is responsible for. */
async function setWaiterTables(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  waiterId: string,
  tableIds: string[]
) {
  await tx.table.updateMany({
    where: { restaurantId, assignedWaiterId: waiterId, id: { notIn: tableIds } },
    data: { assignedWaiterId: null },
  });
  await tx.table.updateMany({
    where: { restaurantId, isActive: true, id: { in: tableIds } },
    data: { assignedWaiterId: waiterId },
  });
}

async function nextCode(restaurantId: string) {
  const codes = await prisma.user.findMany({ where: { restaurantId }, select: { employeeCode: true } });
  return nextEmployeeId(codes.map((u) => u.employeeCode));
}

/** Two owners adding staff at once can pick the same ID; the unique index catches it. */
async function withUniqueCode<T>(restaurantId: string, save: (code: string) => Promise<T>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await save(await nextCode(restaurantId));
    } catch (error) {
      const clash = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!clash || attempt === 3) throw error;
    }
  }
}

async function ensureEmployeeCode(
  restaurantId: string,
  user: { id: string; employeeCode: string | null; role: UserRole }
) {
  if (user.employeeCode || user.role === "OWNER") return;
  await withUniqueCode(restaurantId, (employeeCode) =>
    prisma.user.update({ where: { id: user.id }, data: { employeeCode } })
  );
}

export async function createStaffMember(actor: Actor, input: CreateEmployeeInput) {
  const { restaurantId } = actor;
  const customRole = input.customRoleId
    ? await findCustomRole(restaurantId, input.customRoleId)
    : null;
  const role = customRole?.baseRole ?? input.role;
  const overrides = input.permissionOverrides;
  assertMayManage(actor, { role, customRoleId: customRole?.id, permissionOverrides: overrides });

  const email = input.email.trim().toLowerCase();
  if (email) await assertEmailFree(email);
  if (input.password) await assertNotOwnPassword(actor, input.password);
  const stationIds = role === "KITCHEN" ? input.stationIds : [];
  await assertStations(restaurantId, stationIds);
  const riderCode =
    role === "RIDER" && input.riderCode
      ? await linkRider(restaurantId, input.riderCode, { name: input.name, phone: input.phone })
      : null;

  const pending = input.status === "PENDING";
  const credentials = await credentialData(
    pending ? { pin: null, password: null } : input
  );

  const id = await withUniqueCode(restaurantId, (employeeCode) =>
    prisma.$transaction(async (tx) => {
      const member = await tx.user.create({
        data: {
          restaurantId,
          employeeCode,
          name: input.name,
          email: email || placeholderEmail(),
          phone: input.phone || null,
          avatarUrl: input.avatarUrl || null,
          address: input.address || null,
          joinedAt: input.joinedAt ? new Date(input.joinedAt) : new Date(),
          role,
          customRoleId: customRole?.id ?? null,
          permissionOverrides: overrides ?? undefined,
          assignedStationId: stationIds[0] ?? null,
          workProfile: {
            zones: input.zones,
            stationIds,
            riderCode,
            schedule: input.schedule,
            documents: input.documents ?? [],
          } as unknown as Prisma.InputJsonValue,
          isActive: input.status !== "INACTIVE",
          mustChangeCredential: !pending && input.mustChangeCredential,
          ...credentials,
        },
        select: { id: true },
      });
      if (role === "WAITER") await setWaiterTables(tx, restaurantId, member.id, input.tableIds);
      await recordStaffActivitySafe(tx, {
        restaurantId,
        userId: actor.userId,
        action: `Added ${role.toLowerCase()} "${input.name}" (${employeeCode})`,
        entityType: "User",
        entityId: member.id,
      });
      return member.id;
    })
  );

  await followRider(restaurantId, id);
  const invitation =
    pending || input.sendInvite ? await sendInvitation(actor, id).catch(() => ({ sent: false })) : null;
  return { member: await findMember(restaurantId, id), invitation };
}

export async function updateStaffMember(actor: Actor, targetUserId: string, input: UpdateEmployeeInput) {
  const { restaurantId } = actor;
  const target = await prisma.user.findFirst({ where: { id: targetUserId, restaurantId } });
  if (!target) throw new NotFoundError("Staff member not found.");

  const changesAccess =
    input.customRoleId !== undefined || input.permissionOverrides !== undefined;
  if (changesAccess && !isOwner(actor.role)) {
    throw new ForbiddenError("Only the owner can change permissions.");
  }
  if (target.id === actor.userId) assertMayManage(actor, target);
  else await assertMayManageAccount(actor, target);
  const customRole = input.customRoleId
    ? await findCustomRole(restaurantId, input.customRoleId)
    : null;
  // An owner's role is not editable here, whatever the form sends.
  const role = target.role === "OWNER" ? "OWNER" : (customRole?.baseRole ?? input.role ?? target.role);
  assertMayManage(actor, { role });

  const email = input.email?.trim().toLowerCase();
  if (email) await assertEmailFree(email, targetUserId);

  const profile = parseWorkProfile(target.workProfile);
  const stationIds = input.stationIds ?? profile.stationIds;
  if (input.stationIds) await assertStations(restaurantId, input.stationIds);
  const riderCode =
    input.riderCode && role === "RIDER"
      ? await linkRider(
          restaurantId,
          input.riderCode,
          { name: input.name ?? target.name, phone: input.phone ?? target.phone ?? "" },
          targetUserId
        )
      : input.riderCode === null ? null : profile.riderCode;

  const optional = (value: string | undefined) => (value === undefined ? undefined : value || null);

  if (target.role === "RIDER" && role !== "RIDER") await releaseRiderOf(actor, targetUserId);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      data: {
        name: input.name,
        role,
        email: email === undefined ? undefined : email || (contactEmail(target.email) ? placeholderEmail() : target.email),
        phone: optional(input.phone),
        avatarUrl: optional(input.avatarUrl),
        address: optional(input.address),
        joinedAt: input.joinedAt ? new Date(input.joinedAt) : undefined,
        customRoleId:
          input.customRoleId === undefined
            ? role === target.role ? undefined : null
            : input.customRoleId || null,
        permissionOverrides:
          input.permissionOverrides === undefined
            ? undefined
            : (input.permissionOverrides ?? Prisma.DbNull),
        assignedStationId: input.stationIds ? (stationIds[0] ?? null) : undefined,
        workProfile: {
          zones: input.zones ?? profile.zones,
          stationIds,
          riderCode,
          schedule: input.schedule === undefined ? profile.schedule : input.schedule,
          documents: input.documents === undefined ? profile.documents : input.documents,
        } as unknown as Prisma.InputJsonValue,
      },
    });
    // Tables must not stay with someone who can no longer serve them.
    if (role !== "WAITER" && target.role === "WAITER") {
      await setWaiterTables(tx, restaurantId, targetUserId, []);
    } else if (role === "WAITER" && input.tableIds) {
      await setWaiterTables(tx, restaurantId, targetUserId, input.tableIds);
    }
    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: actor.userId,
      action: `Updated staff member "${input.name ?? target.name}"`,
      entityType: "User",
      entityId: targetUserId,
    });
  });

  // A login that moves to another address may now belong to another person.
  const oldEmail = contactEmail(target.email);
  if (email && oldEmail && email !== oldEmail.toLowerCase()) await forgetPerson(targetUserId);

  // IDs created before they were automatic are filled in on the first edit.
  await ensureEmployeeCode(restaurantId, target);
  if (role === "RIDER" || target.role === "RIDER") await followRider(restaurantId, targetUserId);
  return findMember(restaurantId, targetUserId);
}

/** Accounts are switched off rather than deleted, so their history stays attached. */
export async function setStaffActive(actor: Actor, targetUserId: string, isActive: boolean) {
  const { restaurantId } = actor;
  const target = await prisma.user.findFirst({ where: { id: targetUserId, restaurantId } });
  if (!target) throw new NotFoundError("Staff member not found.");
  if (target.id === actor.userId) throw new ForbiddenError("You cannot change your own account status.");
  await assertMayManageAccount(actor, target);
  if (!isActive && target.role === "OWNER") {
    const owners = await prisma.user.count({ where: { restaurantId, role: "OWNER", isActive: true } });
    if (owners <= 1) {
      throw new AppError("The restaurant must keep at least one active owner.", 400, "LAST_OWNER_PROTECTED");
    }
  }

  if (!isActive && target.role === "RIDER") await releaseRiderOf(actor, targetUserId);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      // Old sessions stay dead even if the account is switched on again.
      data: { isActive, ...(isActive ? {} : { sessionsRevokedAt: new Date() }) },
    });
    if (!isActive) await setWaiterTables(tx, restaurantId, targetUserId, []);
    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: actor.userId,
      action: `${isActive ? "Reactivated" : "Deactivated"} "${target.name}"`,
      entityType: "User",
      entityId: targetUserId,
    });
  });
  if (isActive) await ensureEmployeeCode(restaurantId, target);
  if (isActive && target.role === "RIDER") await followRider(restaurantId, targetUserId, true);
  return findMember(restaurantId, targetUserId);
}

export async function assignTables(actor: Actor, waiterId: string, tableIds: string[]) {
  const { restaurantId } = actor;
  const [waiter] = await peopleIn(restaurantId, { id: waiterId }, { floor: true });
  if (waiter?.access.role !== "WAITER") throw new NotFoundError("Active waiter not found.");

  await prisma.$transaction(async (tx) => {
    await setWaiterTables(tx, restaurantId, waiterId, tableIds);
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
  const [roles, tables, riders, employeeCode] = await Promise.all([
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
    nextCode(restaurantId),
  ]);

  return {
    roles,
    riders,
    nextEmployeeId: employeeCode,
    tables: tables.map(({ assignedWaiter, ...table }) => ({
      ...table,
      assignedWaiterName: assignedWaiter?.name ?? null,
    })),
  };
}
