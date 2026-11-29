import type { Prisma } from "@prisma/client";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";

interface StaffActivityInput {
  restaurantId: string;
  userId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Writes an audit entry when backed by a real persisted User record.
 * Skips logging for ephemeral PIN development sessions to avoid FK errors.
 */
export async function recordStaffActivitySafe(
  tx: Prisma.TransactionClient,
  input: StaffActivityInput
) {
  if (!input.userId || input.userId === PIN_DEV_USER_ID) {
    return;
  }

  const user = await tx.user.findUnique({
    where: { id: input.userId },
    select: { id: true },
  });
  if (!user) {
    return;
  }

  await tx.staffActivityLog.create({
    data: {
      restaurantId: input.restaurantId,
      userId: user.id,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata,
    },
  });
}
