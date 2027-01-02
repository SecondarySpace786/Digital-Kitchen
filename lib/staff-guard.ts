import type { UserRole } from "@prisma/client";
import { canManageStaff, isOwner } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { ownsOrganizationOf, rolesAboveBranch } from "@/services/organization/access.service";
import type { TenantSession } from "@/types";

export type Actor = TenantSession & { restaurantId: string };

/**
 * A manager must not take over an account the owner has given extra access,
 * so those are owner-only just like owners and managers.
 */
export function assertMayManage(
  actor: Actor,
  target: { role: UserRole; customRoleId?: string | null; permissionOverrides?: unknown }
) {
  const elevated = !!target.customRoleId || !!target.permissionOverrides;
  if (!canManageStaff(actor.role, target.role) || (elevated && !isOwner(actor.role))) {
    throw new ForbiddenError("Only the owner can manage this account.");
  }
}

/** Somebody who can sign in as this person, or lock them out, would also hold their head office rights. */
export async function assertMayManageAccount(actor: Actor, target: Parameters<typeof assertMayManage>[1] & { id: string }) {
  assertMayManage(actor, target);
  if ((await rolesAboveBranch(target.id)) && !(await ownsOrganizationOf(actor.userId, actor.restaurantId))) {
    throw new ForbiddenError("This person also works for head office. Only the organization owner can manage this account.");
  }
}
