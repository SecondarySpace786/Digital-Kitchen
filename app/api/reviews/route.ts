import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { getDashboardRestaurantReviews } from "@/services/reviews.service";

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("reports.view");
    if (!session.restaurantId) {
      return NextResponse.json({
        stats: {
          average: 0,
          count: 0,
          recommendPercent: null,
          distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0 })),
        },
        reviews: [],
      });
    }
    const data = await getDashboardRestaurantReviews(session.restaurantId);
    return NextResponse.json({
      stats: data.stats,
      reviews: data.reviews,
      restaurant: data.restaurant,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
