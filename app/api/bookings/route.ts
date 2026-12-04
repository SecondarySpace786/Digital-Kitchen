import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { listRestaurantBookings } from "@/services/booking.service";

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
    ]);
    if (!session.restaurantId) {
      return NextResponse.json({ bookings: [] });
    }
    const bookings = await listRestaurantBookings(session.restaurantId);
    return NextResponse.json({ bookings });
  } catch (error) {
    return handleApiError(error);
  }
}
