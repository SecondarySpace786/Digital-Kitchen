import "server-only";
import { can } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";
import type { PermissionKey } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";

export type PosActor = TenantSession & { restaurantId: string };

export function assertCan(actor: PosActor, ...keys: PermissionKey[]) {
  if (!can(actor, ...keys)) throw new ForbiddenError("Your role cannot do that.");
}

export const isSupervisor = (actor: PosActor) => actor.role === "OWNER" || actor.role === "MANAGER";

/** The signed-in user's id, or null for accounts that have no database row. */
export async function staffId(actor: PosActor) {
  if (actor.userId === PIN_DEV_USER_ID) return null;
  const user = await prisma.user.findUnique({ where: { id: actor.userId }, select: { id: true } });
  return user?.id ?? null;
}
