import "server-only";
import type { Prisma } from "@prisma/client";

/** Follows a complimentary dish through the kitchen. Called inside the order's transaction. */
export async function syncRecoveryOrder(tx: Prisma.TransactionClient, orderId: string, status: string) {
  if (status !== "SERVED" && status !== "COMPLETED" && status !== "CANCELLED") return;
  await tx.serviceRecovery.updateMany({
    where: { resultOrderId: orderId, status: "APPROVED" },
    data: status === "CANCELLED" ? { status: "CANCELLED" } : { status: "COMPLETED", completedAt: new Date() },
  });
}
