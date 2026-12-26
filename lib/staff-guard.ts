import type { UserRole } from "@prisma/client";
import { canManageStaff, isOwner } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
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
