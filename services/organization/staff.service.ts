import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, RiderProfile, UserRole } from "@prisma/client";
import { z } from "zod";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { ORG_PERMISSION_KEYS, ORG_PERMISSIONS, ORG_ROLE_KEYS, ORG_ROLES, orgRole, SENIOR_ROLES, type OrgPermission, type OrgRoleKey } from "@/lib/organization/roles";
import { prisma } from "@/lib/prisma";
import { nextEmployeeId } from "@/lib/employee";
import { FORMER_RIDER } from "@/services/delivery/payroll.service";
import { deliveryReady } from "@/services/delivery/ready";
import { syncRiderAccount } from "@/services/delivery/riders.service";
import { activeGrant, announceAccess } from "./access.service";
import { id, isOrganizationOwner, lockOrganization, logOrganization, orgAction, type OrgActor, type OrgResource } from "./context";

type Db = Prisma.TransactionClient;
/** The organization role that matches a job in a branch. */
const MATCHING: Partial<Record<(typeof BASE_ROLES)[number] | UserRole, OrgRoleKey>> = { MANAGER: "BRANCH_MANAGER", ACCOUNTANT: "ACCOUNTANT" };
const roleKey = z.enum(ORG_ROLE_KEYS as [OrgRoleKey, ...OrgRoleKey[]]);
const BASE_ROLES = ["MANAGER", "ACCOUNTANT", "WAITER", "KITCHEN", "CASHIER", "RECEPTIONIST", "CLEANING", "RIDER"] as const;

/** Nobody hands out more than they hold themselves, and only the owner appoints people above branch level. */
function assertMayGive(actor: OrgActor, role: OrgRoleKey, permissions: Partial<Record<OrgPermission, boolean>>, branchIds: string[] | "ALL") {
  if (isOrganizationOwner(actor)) return;
  if (SENIOR_ROLES.includes(role) || ORG_ROLES[role].rank >= actor.rank) throw new ForbiddenError("Only the organization owner can give this role.");
  if (Object.values(permissions).some(Boolean)) throw new ForbiddenError("Only the organization owner can add permissions.");
  if (branchIds === "ALL") throw new ForbiddenError("Choose the branches this person should work in.");
  branchIds.forEach((branchId) => actor.at(branchId, "org.staff"));
}

const inOrganization = (organizationId: string): Prisma.UserWhereInput => ({
  role: { not: "SUPER_ADMIN" },
  OR: [{ restaurant: { branch: { organizationId } } }, { organizationGrants: { some: { organizationId, revokedAt: null } } }],
});

async function findPerson(tx: Db, actor: OrgActor, userId: string) {
  const person = await tx.user.findFirst({ where: { id: userId, ...inOrganization(actor.organization.id) }, select: { id: true, name: true, role: true, restaurantId: true, isActive: true, employeeCode: true, workProfile: true } });
  if (!person) throw new NotFoundError("Employee not found.");
  return person;
}

async function assertOwnerLeft(tx: Db, organizationId: string, exceptGrant: string) {
  const now = activeGrant();
  const left = await tx.organizationGrant.count({ where: { organizationId, role: "ORGANIZATION_OWNER", scope: "ALL", endsAt: null, revokedAt: now.revokedAt, startsAt: now.startsAt, id: { not: exceptGrant }, user: { isActive: true } } });
  if (!left) throw new ConflictError("The organization must keep at least one owner of all branches.");
}

const grantSchema = z.object({
  id: z.string().max(60).optional(),
  userId: id,
  role: roleKey,
  scope: z.enum(["ALL", "BRANCHES", "REGION"]),
  branchIds: z.array(id).max(200).default([]),
  region: z.string().trim().max(80).transform((v) => v || null).nullish(),
  permissions: z.partialRecord(z.enum(ORG_PERMISSION_KEYS as [OrgPermission, ...OrgPermission[]]), z.boolean()).default({}),
  startsAt: z.union([z.literal("").transform(() => null), z.iso.date().transform((v) => new Date(v))]).nullish(),
  /** Last day of a temporary assignment. */
  endsAt: z.union([z.literal("").transform(() => null), z.iso.date().transform((v) => new Date(new Date(v).getTime() + 86_400_000))]).nullish(),
});

async function saveGrant(actor: OrgActor, input: z.infer<typeof grantSchema>) {
  // Cash and deliveries of a rider are kept per branch, so one rider works in one branch at a time.
  if (input.role === "DELIVERY_RIDER") throw new ConflictError("A rider works in one branch at a time. Move the rider to the other branch instead.");
  const covered = input.scope === "ALL" ? "ALL" as const : input.scope === "REGION" ? actor.branches.filter((b) => b.region?.toLowerCase() === input.region?.toLowerCase()).map((b) => b.id) : input.branchIds;
  if (covered !== "ALL" && !covered.length) throw new ConflictError(input.scope === "REGION" ? "No branch belongs to that region." : "Choose at least one branch.");
  if (covered !== "ALL") covered.forEach((branchId) => actor.at(branchId));
  assertMayGive(actor, input.role, input.permissions, input.scope === "REGION" ? "ALL" : covered);
  if (input.endsAt && input.endsAt <= (input.startsAt ?? new Date())) throw new ConflictError("The last day must come after the first.");
  const data = {
    role: input.role, scope: input.scope, branchIds: input.scope === "BRANCHES" ? input.branchIds : [], region: input.scope === "REGION" ? input.region ?? null : null,
    permissions: input.permissions as Prisma.InputJsonValue, endsAt: input.endsAt ?? null, ...(input.startsAt && { startsAt: input.startsAt }),
  };
  await prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const person = await findPerson(tx, actor, input.userId);
    if (person.id === actor.userId) throw new ForbiddenError("You cannot change your own access.");
    if (input.id) {
      const current = await tx.organizationGrant.findFirst({ where: { id: input.id, organizationId: actor.organization.id, userId: person.id, revokedAt: null } });
      if (!current) throw new NotFoundError("This assignment has ended.");
      assertMayGive(actor, current.role as OrgRoleKey, {}, current.scope === "BRANCHES" ? current.branchIds : "ALL");
      if (current.role === "ORGANIZATION_OWNER" && (input.role !== "ORGANIZATION_OWNER" || input.scope !== "ALL" || input.endsAt)) await assertOwnerLeft(tx, actor.organization.id, current.id);
      await tx.organizationGrant.update({ where: { id: current.id }, data });
    } else await tx.organizationGrant.create({ data: { ...data, organizationId: actor.organization.id, userId: person.id, createdBy: actor.name } });
    await announceAccess(tx, person.id);
    await logOrganization(tx, actor, { branchId: covered !== "ALL" && covered.length === 1 ? covered[0] : null, kind: "STAFF", action: `${person.name}: ${ORG_ROLES[input.role].label}, ${input.scope === "ALL" ? "all branches" : input.scope === "REGION" ? `region ${input.region}` : `${covered.length} ${covered.length === 1 ? "branch" : "branches"}`}`, refId: person.id });
  });
}

async function revokeGrant(actor: OrgActor, grantId: string) {
  await prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const grant = await tx.organizationGrant.findFirst({ where: { id: grantId, organizationId: actor.organization.id, revokedAt: null }, include: { user: { select: { name: true } } } });
    if (!grant) throw new NotFoundError("This assignment has ended.");
    if (grant.userId === actor.userId) throw new ForbiddenError("You cannot end your own access.");
    assertMayGive(actor, grant.role as OrgRoleKey, {}, grant.scope === "BRANCHES" ? grant.branchIds : "ALL");
    if (grant.role === "ORGANIZATION_OWNER") await assertOwnerLeft(tx, actor.organization.id, grant.id);
    await tx.organizationGrant.update({ where: { id: grant.id }, data: { revokedAt: new Date(), revokedBy: actor.name } });
    await announceAccess(tx, grant.userId);
    await logOrganization(tx, actor, { kind: "STAFF", action: `Ended ${grant.user.name}'s access as ${orgRole(grant.role)?.label ?? grant.role}`, refId: grant.userId });
  });
}

/** Changing somebody's job by moving them follows the limits of giving a role, and nobody moves a person above them. */
async function assertMayMove(tx: Db, actor: OrgActor, person: { id: string; role: UserRole }, role: (typeof BASE_ROLES)[number], branchIds: string[]) {
  if (isOrganizationOwner(actor)) return;
  for (const key of [MATCHING[person.role], MATCHING[role]]) if (key) assertMayGive(actor, key, {}, branchIds);
  const grants = await tx.organizationGrant.findMany({ where: { userId: person.id, revokedAt: null, OR: activeGrant().OR }, select: { role: true } });
  if (grants.some((g) => (orgRole(g.role)?.rank ?? 0) >= actor.rank)) throw new ForbiddenError("Only the organization owner can move this person.");
}

const moveSchema = z.object({
  userId: id, toId: id, role: z.enum(BASE_ROLES), effectiveOn: z.union([z.literal("").transform(() => null), z.iso.date().transform((v) => new Date(v))]).nullish(),
  note: z.string().trim().max(300).transform((v) => v || null).nullish(),
});

/** What was agreed with a rider personally. Zones and the cash limit belong to the branch. */
const agreedTerms = ({ whatsapp, emergencyName, emergencyPhone, vehicleModel, vehicleColor, licenceNumber, licenceExpiry, vehicleExpiry, employment, payModel, monthlySalary, perDelivery, perKm, includedKm, feePercent }: RiderProfile) =>
  ({ whatsapp, emergencyName, emergencyPhone, vehicleModel, vehicleColor, licenceNumber, licenceExpiry, vehicleExpiry, employment, payModel, monthlySalary, perDelivery, perKm, includedKm, feePercent });

/**
 * Changes the branch somebody belongs to. Their shifts, sales and activity stay with the branch where they happened.
 */
async function carryOut(tx: Db, move: { id: string; organizationId: string; userId: string; fromId: string; toId: string; role: string; createdBy: string; userName: string; fromName: string; toName: string }) {
  const person = await tx.user.findUniqueOrThrow({ where: { id: move.userId } });
  if (person.restaurantId !== move.fromId) throw new ConflictError(`${move.userName} no longer works in ${move.fromName}.`);
  const open = await tx.staffShift.count({ where: { userId: person.id, clockOutAt: null } });
  if (open) throw new ConflictError(`${move.userName} is clocked in. End the shift first.`);
  if (person.role === "RIDER") {
    const active = await tx.delivery.count({ where: { restaurantId: move.fromId, rider: { profile: { userId: person.id } }, status: { notIn: ["DELIVERED", "FAILED", "CANCELLED"] } } });
    if (active) throw new ConflictError(`${move.userName} still has deliveries to finish.`);
  }
  await tx.table.updateMany({ where: { assignedWaiterId: person.id }, data: { assignedWaiterId: null } });
  const before = person.role === "RIDER" ? await tx.riderProfile.findUnique({ where: { userId: person.id } }) : null;
  if (person.role === "RIDER") {
    // The old rider record keeps its deliveries and cash. Only the link to the person ends.
    await tx.deliveryRider.updateMany({ where: { restaurantId: move.fromId, profile: { userId: person.id } }, data: { isActive: false, availability: "OFFLINE" } });
    await tx.riderProfile.updateMany({ where: { userId: person.id }, data: { userId: null, status: "OFFLINE" } });
  }
  const profile = person.workProfile && typeof person.workProfile === "object" ? person.workProfile as Prisma.JsonObject : {};
  const codes = await tx.user.findMany({ where: { restaurantId: move.toId }, select: { employeeCode: true } });
  const riderCode = move.role === "RIDER" ? `RDR-${randomBytes(6).toString("hex").toUpperCase()}` : null;
  if (riderCode) await tx.deliveryRider.create({ data: { restaurantId: move.toId, riderCode, name: person.name, phone: person.phone ?? "" } });
  const taken = codes.some((c) => c.employeeCode === person.employeeCode);
  await tx.user.update({
    where: { id: person.id },
    data: {
      restaurantId: move.toId, role: move.role as (typeof BASE_ROLES)[number], customRoleId: null, permissionOverrides: {}, assignedStationId: null, assignedZone: null,
      employeeCode: taken || !person.employeeCode ? nextEmployeeId(codes.map((c) => c.employeeCode)) : person.employeeCode,
      workProfile: { ...profile, zones: [], stationIds: [], riderCode },
      // Every device signs in again, so no old page keeps the former branch.
      sessionsRevokedAt: new Date(),
    },
  });
  if (riderCode && (await deliveryReady())) {
    await syncRiderAccount(move.toId, person.id, tx);
    if (before) await tx.riderProfile.updateMany({ where: { userId: person.id }, data: agreedTerms(before) });
  }
  await tx.branch.updateMany({ where: { restaurantId: move.fromId, managerId: person.id }, data: { managerId: null } });
  await tx.staffMove.update({ where: { id: move.id }, data: { status: "DONE", doneAt: new Date() } });
  await tx.organizationEvent.createMany({ data: [move.fromId, move.toId].map((branchId) => ({ organizationId: move.organizationId, branchId, kind: "STAFF", action: `${move.userName} moved from ${move.fromName} to ${move.toName}`, refId: person.id, actorName: move.createdBy, ...(before && { details: { [FORMER_RIDER]: before.riderId } }) })) });
}

export async function runDueStaffMoves(now = new Date()) {
  const due = await prisma.staffMove.findMany({ where: { status: "PENDING", effectiveOn: { lte: now } }, orderBy: { effectiveOn: "asc" }, take: 200 });
  let done = 0;
  for (const move of due) {
    try {
      await prisma.$transaction((tx) => carryOut(tx, move));
      done += 1;
    } catch (error) {
      // Tried again on the next run, for example after the shift has ended.
      await prisma.staffMove.updateMany({ where: { id: move.id, status: "PENDING" }, data: { note: error instanceof Error ? error.message.slice(0, 300) : null } });
    }
  }
  return done;
}

export const staffResource = {
  any: ["org.staff"],
  read: async (actor) => {
    const reach = actor.where("org.staff");
    const ids = reach.map((b) => b.id);
    const sees = (branchId: string | null) => !!branchId && ids.includes(branchId);
    const [people, grants, moves] = await Promise.all([
      prisma.user.findMany({ where: inOrganization(actor.organization.id), select: { id: true, name: true, email: true, phone: true, role: true, employeeCode: true, avatarUrl: true, isActive: true, restaurantId: true, joinedAt: true, customRole: { select: { name: true } }, shifts: { where: { clockOutAt: null }, select: { restaurantId: true }, take: 1 } }, orderBy: { name: "asc" }, take: 3000 }),
      prisma.organizationGrant.findMany({ where: { organizationId: actor.organization.id, revokedAt: null }, orderBy: { createdAt: "asc" } }),
      prisma.staffMove.findMany({ where: { organizationId: actor.organization.id }, orderBy: { createdAt: "desc" }, take: 300 }),
    ]);
    const everywhere = actor.canEverywhere("org.staff");
    const visible = people.filter((p) => everywhere || sees(p.restaurantId) || grants.some((g) => g.userId === p.id && g.branchIds.some(sees)));
    const names = new Map(actor.branches.map((b) => [b.id, b.name]));
    return {
      me: actor.userId, owner: isOrganizationOwner(actor),
      branches: reach.map((b) => ({ id: b.id, name: b.name, code: b.code, region: b.region, kind: b.kind, status: b.status })),
      regions: [...new Set(actor.branches.map((b) => b.region).filter(Boolean))],
      roles: ORG_ROLE_KEYS.filter((key) => isOrganizationOwner(actor) || (!SENIOR_ROLES.includes(key) && ORG_ROLES[key].rank < actor.rank)).map((key) => ({ key, label: ORG_ROLES[key].label, description: ORG_ROLES[key].description, org: ORG_ROLES[key].org })),
      permissions: ORG_PERMISSIONS,
      people: visible.map(({ shifts, customRole, email, ...p }) => ({
        ...p, email: email.endsWith(".invalid") ? null : email, roleName: customRole?.name ?? null, branch: p.restaurantId ? names.get(p.restaurantId) ?? null : null, onShiftAt: shifts[0] ? names.get(shifts[0].restaurantId) ?? null : null,
        grants: grants.filter((g) => g.userId === p.id).map((g) => ({
          id: g.id, role: g.role, label: orgRole(g.role)?.label ?? g.role, scope: g.scope, branchIds: g.branchIds, region: g.region, permissions: g.permissions, startsAt: g.startsAt, endsAt: g.endsAt,
          where: g.scope === "ALL" ? "All branches" : g.scope === "REGION" ? `Region ${g.region}` : g.branchIds.map((b) => names.get(b) ?? "—").join(", "),
        })),
      })),
      moves: moves.filter((m) => everywhere || sees(m.fromId) || sees(m.toId)),
    };
  },
  actions: {
    assign: orgAction(["org.staff"], grantSchema, saveGrant),
    revoke: orgAction(["org.staff"], z.object({ id: z.string().max(60) }), (actor, input) => revokeGrant(actor, input.id)),
    move: orgAction(["org.staff"], moveSchema, async (actor, input) => {
      const target = actor.at(input.toId, "org.staff");
      return prisma.$transaction(async (tx) => {
        await lockOrganization(tx, actor.organization.id);
        const person = await findPerson(tx, actor, input.userId);
        if (person.id === actor.userId) throw new ForbiddenError("You cannot move yourself.");
        if (person.role === "OWNER") throw new ForbiddenError("Owners are not moved. Give them access to the other branch instead.");
        if (!person.restaurantId) throw new ConflictError("This person has no branch.");
        const from = actor.at(person.restaurantId, "org.staff");
        if (from.id === target.id) throw new ConflictError(`${person.name} already works in ${target.name}.`);
        await assertMayMove(tx, actor, person, input.role, [from.id, target.id]);
        if (await tx.staffMove.count({ where: { userId: person.id, status: "PENDING" } })) throw new ConflictError(`A move is already planned for ${person.name}.`);
        const move = await tx.staffMove.create({
          data: { organizationId: actor.organization.id, userId: person.id, userName: person.name, fromId: from.id, fromName: from.name, toId: target.id, toName: target.name, role: input.role, note: input.note ?? null, effectiveOn: input.effectiveOn ?? new Date(), status: "PENDING", createdBy: actor.name },
        });
        const later = move.effectiveOn.getTime() > Date.now();
        if (later) await logOrganization(tx, actor, { branchId: target.id, kind: "STAFF", action: `Planned: ${person.name} moves to ${target.name}`, refId: person.id });
        else await carryOut(tx, move);
        return { planned: later };
      });
    }),
    cancelMove: orgAction(["org.staff"], z.object({ id }), async (actor, input) => {
      const move = await prisma.staffMove.findFirst({ where: { id: input.id, organizationId: actor.organization.id } });
      if (!move) throw new NotFoundError("Move not found.");
      actor.at(move.toId, "org.staff");
      const { count } = await prisma.staffMove.updateMany({ where: { id: move.id, status: "PENDING" }, data: { status: "CANCELLED" } });
      if (!count) throw new ConflictError("This move has already happened.");
      await logOrganization(prisma, actor, { branchId: move.toId, kind: "STAFF", action: `Cancelled the move of ${move.userName}`, refId: move.userId });
    }),
  },
} satisfies OrgResource;
