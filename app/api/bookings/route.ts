import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { listRestaurantBookings } from "@/services/booking.service";

function isTransientDbError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes("P1001") ||
    msg.includes("P1017") ||
    msg.includes("Can't reach database server") ||
    msg.includes("ConnectionReset") ||
    msg.includes("ECONNRESET")
  );
}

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
    if (isTransientDbError(error)) {
      console.warn("[BOOKINGS_API_TRANSIENT_DB]", error);
      return NextResponse.json(
        {
          bookings: [],
          degraded: true,
          error: {
            code: "DB_UNAVAILABLE",
            message: "Database temporarily unavailable. Retrying shortly.",
          },
        },
        { status: 503 }
      );
    }
    return handleApiError(error);
  }
}
