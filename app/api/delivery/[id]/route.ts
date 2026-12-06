import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  updateDeliveryRecord,
  updateDeliverySchema,
} from "@/services/delivery.service";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER",
    ]);
    const { id } = await params;
    const body = await request.json();
    const parsed = updateDeliverySchema.parse(body);
    const delivery = await updateDeliveryRecord(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ delivery });
  } catch (error) {
    return handleApiError(error);
  }
}
