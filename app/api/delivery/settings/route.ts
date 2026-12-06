import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  deliverySettingsSchema,
  updateDeliverySettings,
} from "@/services/delivery.service";

export async function PATCH(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = deliverySettingsSchema.parse(body);
    const settings = await updateDeliverySettings(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}
