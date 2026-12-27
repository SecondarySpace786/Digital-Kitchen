import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { getPublicRestaurantReviews } from "@/services/reviews.service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  await connection();
  try {
    const { slug } = await params;
    const data = await getPublicRestaurantReviews(slug);
    return NextResponse.json({
      restaurant: data.restaurant,
      stats: data.stats,
      reviews: data.restaurant.publicReviewsEnabled ? data.reviews : [],
    });
  } catch (error) {
    return handleApiError(error);
  }
}
