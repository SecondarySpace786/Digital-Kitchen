import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import type { OrgPermission } from "@/lib/organization/roles";
import { ORG_ROLES, orgRole } from "@/lib/organization/roles";
import { parseOrganizationSettings, type OrganizationSettings } from "@/lib/organization/settings";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";
import { loadStaff } from "@/lib/viewer";
import { can } from "@/lib/access";
import type { PermissionKey } from "@/lib/rbac";
import { loadGrants, orgPermissionsAt, resolveSeat } from "./access.service";
import { requireOrganizationTables } from "./ready";

export { id, money, optionalDate, optionalId, optionalText, positive, quantity, text } from "@/services/inventory/context";

const branchSelect = {
  restaurantId: true, organizationId: true, code: true, kind: true, status: true, statusNote: true, isMain: true, city: true, province: true, country: true, region: true,
  opensOn: true, managerId: true,
  restaurant: { select: { name: true, slug: true, isActive: true, timezone: true, currency: true } },
} satisfies Prisma.BranchSelect;

type Row = Prisma.BranchGetPayload<{ select: typeof branchSelect }>;
export type OrgBranch = Omit<Row, "restaurant" | "restaurantId"> & Row["restaurant"] & { id: string };

export const readBranches = async (organizationId: string, db: Prisma.TransactionClient = prisma): Promise<OrgBranch[]> =>
  (await db.branch.findMany({ where: { organizationId }, select: branchSelect, orderBy: [{ isMain: "desc" }, { code: "asc" }] }))
    .map(({ restaurant, restaurantId, ...branch }) => ({ ...branch, ...restaurant, id: restaurantId }));

/** A role for some branches never ranks with the people responsible for all of them. */
const BELOW_HEAD_OFFICE = ORG_ROLES.REGIONAL_MANAGER.rank;

/** Somebody working for the organization, with what they may do in each of its branches. */
export interface OrgActor {
  userId: string;
  name: string;
  /** The branch this browser tab is in. */
  seatId: string;
  /** When they signed in, for actions that need a recent sign-in. */
  authAt?: number;
  /** The highest role they hold, for deciding whom they may manage. */
  rank: number;
  organization: { id: string; name: string; slug: string; currency: string; timezone: string; logoUrl: string | null; settings: OrganizationSettings };
  branches: OrgBranch[];
  permissionsAt: (branchId: string) => readonly OrgPermission[];
  /** At least one branch gives this permission. */
  can: (...keys: OrgPermission[]) => boolean;
  /** Every branch, present and future, gives this permission. */
  canEverywhere: (key: OrgPermission) => boolean;
  /** At least one role that may also change things gives this permission. */
  mayChange: (key: OrgPermission) => boolean;
  /** Branches where the permission is held. */
  where: (...keys: OrgPermission[]) => OrgBranch[];
  /** The branch, or an error when it is missing, belongs to another organization or is not theirs. */
  at: (branchId: string, ...keys: OrgPermission[]) => OrgBranch;
}

export async function organizationActor(session: TenantSession & { restaurantId: string }): Promise<OrgActor> {
  await requireOrganizationTables();
  if (!session.organizationId || session.previewLabel) throw new ForbiddenError("Head office is not available here.");
  const [organization, branches, grants, staff] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: session.organizationId } }),
    readBranches(session.organizationId),
    loadGrants(session.userId),
    loadStaff(session.userId),
  ]);
  if (!staff) throw new ForbiddenError();
  const own = grants.filter((g) => g.organizationId === organization.id);
  const home = { restaurantId: staff.restaurant?.id ?? null, access: staff.access };
  const held = new Map(branches.map((b) => [b.id, orgPermissionsAt(own, { ...b, restaurantId: b.id }, home)]));
  const has = (branchId: string, keys: OrgPermission[]) => keys.some((key) => held.get(branchId)?.includes(key));
  const everywhere = own.filter((g) => g.scope === "ALL");
  return {
    userId: session.userId,
    name: session.name,
    seatId: session.restaurantId,
    authAt: session.authAt,
    rank: Math.max(0, ...own.map((g) => Math.min(orgRole(g.role)?.rank ?? 0, g.scope === "ALL" ? Infinity : BELOW_HEAD_OFFICE))),
    organization: { ...organization, settings: parseOrganizationSettings(organization.settings) },
    branches,
    permissionsAt: (branchId) => held.get(branchId) ?? [],
    can: (...keys) => branches.some((b) => has(b.id, keys)),
    canEverywhere: (key) => everywhere.some((g) => {
      const changes = g.permissions as Partial<Record<OrgPermission, boolean>>;
      return changes[key] ?? orgRole(g.role)?.org.includes(key) ?? false;
    }),
    mayChange: (key) => own.some((g) => !orgRole(g.role)?.readOnly && ((g.permissions as Partial<Record<OrgPermission, boolean>>)[key] ?? orgRole(g.role)?.org.includes(key))),
    where: (...keys) => branches.filter((b) => has(b.id, keys)),
    at: (branchId, ...keys) => {
      const branch = branches.find((b) => b.id === branchId);
      if (!branch) throw new NotFoundError("Branch not found.");
      if (keys.length && !has(branchId, keys)) throw new ForbiddenError(`You may not do this for ${branch.name}.`);
      return branch;
    },
  };
}

export const isOrganizationOwner = (actor: OrgActor) => actor.rank >= ORG_ROLES.ORGANIZATION_OWNER.rank;

export interface OrgAction {
  any: OrgPermission[];
  run: (actor: OrgActor, body: unknown) => Promise<unknown>;
}

/** One head office screen's data and the changes it may ask for. */
export interface OrgResource {
  any: OrgPermission[];
  read: (actor: OrgActor, query: URLSearchParams) => Promise<unknown>;
  actions?: Record<string, OrgAction>;
}

export const orgAction = <S extends z.ZodType>(any: OrgPermission[], schema: S, run: (actor: OrgActor, input: z.infer<S>) => Promise<unknown>): OrgAction => ({
  any, run: (actor, body) => run(actor, schema.parse(body)),
});

/** An empty list means that the action checks the person's rights inside the branches itself. */
export function requireAny(actor: OrgActor, keys: OrgPermission[]) {
  if (keys.length && !actor.can(...keys)) throw new ForbiddenError();
}

export function requireEverywhere(actor: OrgActor, key: OrgPermission) {
  if (!actor.canEverywhere(key)) throw new ForbiddenError("Only somebody responsible for all branches can do this.");
}

/** The person as an employee of one branch, or an error when they lack this right there. */
export async function branchStaff(actor: OrgActor, branchId: string, key: PermissionKey) {
  const branch = actor.at(branchId);
  const staff = await loadStaff(actor.userId);
  const { seat, refused } = staff ? await resolveSeat(staff, branchId) : { seat: null, refused: true };
  if (!seat || refused || seat.readOnly || !can(seat.access, key)) throw new ForbiddenError(`You may not do this for ${branch.name}.`);
  return { ...seat.access, userId: actor.userId, email: "", name: actor.name, authMode: "traditional" as const, restaurantId: branchId, restaurantSlug: seat.restaurant.slug, restaurantName: seat.restaurant.name };
}

interface OrgEvent {
  branchId?: string | null;
  kind: string;
  action: string;
  refId?: string | null;
  details?: Prisma.InputJsonValue;
}

export const logOrganization = (db: Prisma.TransactionClient, actor: Pick<OrgActor, "userId" | "name"> & { organization: { id: string } }, ...events: OrgEvent[]) =>
  db.organizationEvent.createMany({ data: events.map((event) => ({ ...event, organizationId: actor.organization.id, actorId: actor.userId, actorName: actor.name })) });

/** Holds other writers of this organization back until the transaction ends. */
export const lockOrganization = (tx: Prisma.TransactionClient, organizationId: string) =>
  tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${organizationId} FOR UPDATE`;

export const notNow = (message: string, code = "NOT_NOW") => new AppError(message, 409, code);
