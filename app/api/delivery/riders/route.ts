import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  riderSchema,
  upsertDeliveryRider,
} from "@/services/delivery.service";

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = riderSchema.parse(body);
    const rider = await upsertDeliveryRider(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ rider }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = riderSchema.parse(body);
    const rider = await upsertDeliveryRider(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ rider });
  } catch (error) {
    return handleApiError(error);
  }
}
