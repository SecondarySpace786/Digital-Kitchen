import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { assertMayRecordPayment } from "@/lib/delivery-permissions";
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
    const session = await requireApiPermission("delivery.manage");
    const { id } = await params;
    const body = await request.json();
    const parsed = updateDeliverySchema.parse(body);
    assertMayRecordPayment(session, parsed.paymentStatus);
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
