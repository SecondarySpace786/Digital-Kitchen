import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import { covers, isOperating } from "@/lib/organization/branch";
import { branchPermissions, derivedOrgPermissions, orgPermissions, orgRole, ORG_ROLES, type OrgPermission, type OrgRole } from "@/lib/organization/roles";
import { prisma } from "@/lib/prisma";
import type { StaffAccess } from "@/types";
import { organizationReady, organizationReadyNow } from "./ready";

const branchSelect = {
  restaurantId: true, organizationId: true, code: true, kind: true, status: true, isMain: true, city: true, region: true,
  restaurant: { select: { id: true, slug: true, name: true, isActive: true } },
  organization: { select: { id: true, name: true, _count: { select: { branches: true } } } },
} satisfies Prisma.BranchSelect;

export type BranchRow = Prisma.BranchGetPayload<{ select: typeof branchSelect }>;

/** Grants that count right now. Temporary ones start and end by themselves. */
export const activeGrant = (now = new Date()) =>
  ({ revokedAt: null, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }) satisfies Prisma.OrganizationGrantWhereInput;

export const loadGrants = cache(async (userId: string) =>
  (await organizationReady()) ? prisma.organizationGrant.findMany({ where: { userId, ...activeGrant() } }) : []);

export type Grant = Awaited<ReturnType<typeof loadGrants>>[number];

export interface Seat {
  restaurant: { id: string; slug: string; name: string };
  access: StaffAccess;
  organizationId: string | null;
  organizationName: string | null;
  branchKind: "BRANCH" | "WAREHOUSE";
  org: OrgPermission[];
  readOnly: boolean;
  /** Shown instead of the name of the base role. */
  roleLabel?: string;
  landing?: string;
}

interface Staff {
  id: string;
  access: StaffAccess;
  restaurant: { id: string; slug: string; name: string; isActive: boolean } | null;
}

const strongest = (grants: Grant[]) =>
  grants.map((grant) => ({ grant, role: orgRole(grant.role) })).filter((g): g is { grant: Grant; role: OrgRole } => !!g.role).sort((a, b) => b.role.rank - a.role.rank);

/** What a grant lets somebody do inside a branch that is not their own. Tables, zones and stations of the home branch do not count there. */
const accessOf = (role: OrgRole, home: StaffAccess): StaffAccess => ({
  role: role.base,
  permissions: branchPermissions(role),
  scope: "ENTIRE_RESTAURANT",
  employeeCode: home.employeeCode, assignedZone: null, assignedStationId: null, zones: [], stationIds: [],
  riderCode: role.base === "RIDER" ? home.riderCode : null,
});

/** Organization permissions of one person in one branch: everything their grants there give, plus what their own job there gives. */
export function orgPermissionsAt(grants: Grant[], branch: { restaurantId: string; organizationId: string; region: string | null }, home: { restaurantId: string | null; access: StaffAccess } | null): OrgPermission[] {
  const result = new Set<OrgPermission>();
  for (const { grant, role } of strongest(grants.filter((g) => covers(g, branch)))) orgPermissions(role, grant.permissions).forEach((p) => result.add(p));
  if (home?.restaurantId === branch.restaurantId) derivedOrgPermissions((key) => can(home.access, key)).forEach((p) => result.add(p));
  return [...result];
}

const plainSeat = (staff: Staff): Seat | null =>
  staff.restaurant?.isActive
    ? { restaurant: staff.restaurant, access: staff.access, organizationId: null, organizationName: null, branchKind: "BRANCH", org: [], readOnly: false }
    : null;

function seatIn(staff: Staff, branch: BranchRow, grants: Grant[]): Seat | null {
  if (!branch.restaurant.isActive || !isOperating(branch.status)) return null;
  const isHome = staff.restaurant?.id === branch.restaurantId;
  const here = strongest(grants.filter((g) => covers(g, branch)));
  if (!isHome && !here.length) return null;
  const [top] = here;
  // An owner at home is never lowered by a smaller role.
  const own = isHome && (!top || staff.access.role === "OWNER");
  const org = orgPermissionsAt(grants, branch, { restaurantId: staff.restaurant?.id ?? null, access: staff.access });
  const alone = branch.organization._count.branches === 1;
  const warehouse = branch.kind === "WAREHOUSE";
  const access = own ? staff.access : accessOf(top.role, staff.access);
  return {
    restaurant: branch.restaurant,
    access,
    organizationId: branch.organizationId,
    organizationName: branch.organization.name,
    branchKind: warehouse ? "WAREHOUSE" : "BRANCH",
    // With one branch there is nothing to compare or to send. Only opening a second one makes sense.
    org: alone ? org.filter((key) => key === "org.branches") : org,
    readOnly: !own && !!top.role.readOnly,
    ...(own ? {} : { roleLabel: top.role.label, landing: top.role.landing }),
    ...(warehouse && { landing: can(access, "inventory.view") ? "/dashboard/inventory" : "/dashboard/faq" }),
  };
}

/**
 * Where somebody works now. `wanted` is a wish from a cookie or a browser tab: it counts only when their own job or a grant allows it.
 * `refused` tells the caller that the wish was not allowed.
 */
export async function resolveSeat(staff: Staff, wanted: string | null): Promise<{ seat: Seat | null; refused: boolean }> {
  const homeId = staff.restaurant?.id ?? null;
  if (!(await organizationReady())) return { seat: plainSeat(staff), refused: !!wanted && wanted !== homeId };
  const ids = [...new Set([homeId, wanted].filter((id): id is string => !!id))];
  const [grants, rows] = await Promise.all([
    loadGrants(staff.id),
    ids.length ? prisma.branch.findMany({ where: { restaurantId: { in: ids } }, select: branchSelect }) : [],
  ]);
  const at = (id: string | null) => rows.find((row) => row.restaurantId === id);
  const chosen = at(wanted) ?? null;
  const seat = chosen && seatIn(staff, chosen, grants);
  if (seat) return { seat, refused: false };
  const refused = !!wanted && wanted !== homeId;
  const home = at(homeId);
  // A restaurant made before its branch record exists still opens as before.
  const own = home ? seatIn(staff, home, grants) : plainSeat(staff);
  if (own) return { seat: own, refused };
  const [first] = await reachableBranches(staff.id, null, grants);
  return { seat: first ? seatIn(staff, first, grants) : null, refused };
}

/** Every branch a person may open: their own and those of their grants. */
export async function reachableBranches(userId: string, homeId: string | null, known?: Grant[]) {
  if (!(await organizationReady())) return [];
  const grants = known ?? (await loadGrants(userId));
  const organizations = [...new Set(grants.map((g) => g.organizationId))];
  const rows = await prisma.branch.findMany({
    where: { OR: [{ organizationId: { in: organizations } }, ...(homeId ? [{ restaurantId: homeId }] : [])] },
    select: branchSelect,
    orderBy: [{ isMain: "desc" }, { code: "asc" }],
  });
  return rows.filter((row) => isOperating(row.status) && row.restaurant.isActive && (row.restaurantId === homeId || grants.some((g) => covers(g, row))));
}

/**
 * Employees of a branch: those who belong to it and those assigned to it from another branch.
 * `floor` leaves out people who only oversee the branch, such as owners and auditors.
 */
export async function staffOf(restaurantId: string, { floor = true } = {}): Promise<Prisma.UserWhereInput> {
  if (!(await organizationReady())) return { restaurantId };
  const branch = await prisma.branch.findUnique({ where: { restaurantId }, select: { organizationId: true, region: true } });
  return branch ? staffWhere(restaurantId, branch, floor) : { restaurantId };
}

const FLOOR_ROLES = Object.entries(ORG_ROLES).filter(([, role]) => "floor" in role && role.floor).map(([key]) => key);

function staffWhere(restaurantId: string, branch: { organizationId: string; region: string | null }, floor: boolean): Prisma.UserWhereInput {
  const { OR: time, ...rest } = activeGrant();
  return {
    OR: [
      { restaurantId },
      {
        organizationGrants: {
          some: {
            ...rest,
            organizationId: branch.organizationId,
            ...(floor && { role: { in: FLOOR_ROLES } }),
            AND: [
              { OR: time },
              { OR: [{ scope: "ALL" }, { scope: "BRANCHES", branchIds: { has: restaurantId } }, ...(branch.region ? [{ scope: "REGION", region: { equals: branch.region, mode: "insensitive" as const } }] : [])] },
            ],
          },
        },
      },
    ],
  };
}

/** Whether somebody may still work in a branch. Used by connections that stay open for hours. */
export async function mayEnter(user: { id: string; restaurantId: string | null }, restaurantId: string) {
  if (user.restaurantId === restaurantId) return true;
  if (!organizationReadyNow() && !(await organizationReady())) return false;
  const [branch, grants] = await Promise.all([
    prisma.branch.findUnique({ where: { restaurantId }, select: { restaurantId: true, organizationId: true, region: true, status: true } }),
    prisma.organizationGrant.findMany({ where: { userId: user.id, ...activeGrant() } }),
  ]);
  return !!branch && isOperating(branch.status) && grants.some((g) => covers(g, branch));
}
