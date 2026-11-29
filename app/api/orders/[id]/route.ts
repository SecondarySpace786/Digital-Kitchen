import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { updateOrderStatus } from "@/services/operations.service";

const updateStatusSchema = z.object({
  status: z.enum([
    "PENDING_APPROVAL",
    "APPROVED",
    "PREPARING",
    "READY",
    "SERVED",
    "COMPLETED",
    "CANCELLED",
  ]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "KITCHEN",
      "CASHIER",
    ]);
    const { id } = await context.params;
    const body = await request.json();
    const { status } = updateStatusSchema.parse(body);
    const updated = await updateOrderStatus(
      session.restaurantId!,
      session.userId,
      id,
      status
    );
    return NextResponse.json({ order: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
