import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  updateBookingSchema,
  updateRestaurantBooking,
} from "@/services/booking.service";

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
    ]);
    const { id } = await params;
    const body = await request.json();
    const parsed = updateBookingSchema.parse(body);
    const updated = await updateRestaurantBooking(
      session.restaurantId!,
      id,
      parsed
    );
    return NextResponse.json({ booking: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
