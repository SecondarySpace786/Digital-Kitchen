import "server-only";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { parseStructuredReviewComment } from "@/lib/review-comment";

export interface ParsedReviewDetail {
  id: string;
  rating: number;
  guestName: string;
  tableNumber: string | null;
  createdAt: string;
  writtenComment: string | null;
  foodRating: number | null;
  serviceRating: number | null;
  ambienceRating: number | null;
  valueRating: number | null;
  tags: string[];
  wouldRecommend: boolean | null;
}

export async function getPublicRestaurantReviews(slug: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      address: true,
      phone: true,
      openingTime: true,
      closingTime: true,
      openingDays: true,
      publicReviewsEnabled: true,
      reviewsPerPage: true,
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  return buildRestaurantReviewsPayload(restaurant);
}

export async function getDashboardRestaurantReviews(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      address: true,
      phone: true,
      openingTime: true,
      closingTime: true,
      openingDays: true,
      publicReviewsEnabled: true,
      reviewsPerPage: true,
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  return buildRestaurantReviewsPayload(restaurant);
}

async function buildRestaurantReviewsPayload(restaurant: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string | null;
  phone: string | null;
  openingTime: string | null;
  closingTime: string | null;
  openingDays: string | null;
  publicReviewsEnabled: boolean;
  reviewsPerPage: number;
}) {

  const [reviews, agg] = await Promise.all([
    prisma.review.findMany({
      where: { restaurantId: restaurant.id },
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        table: { select: { number: true } },
        customer: { select: { name: true } },
      },
    }),
    prisma.review.aggregate({
      where: { restaurantId: restaurant.id },
      _avg: { rating: true },
      _count: { id: true },
    }),
  ]);

  const parsedReviews: ParsedReviewDetail[] = reviews.map((r) => {
    const parsed = parseStructuredReviewComment(r.comment);
    return {
      id: r.id,
      rating: r.rating,
      guestName: r.customer?.name ?? "Verified Diner",
      tableNumber: r.table?.number ?? null,
      createdAt: r.createdAt.toISOString(),
      ...parsed,
    };
  });

  const distribution = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: parsedReviews.filter((r) => r.rating === star).length,
  }));

  const recommendEntries = parsedReviews.filter(
    (r) => r.wouldRecommend !== null
  );
  const recommendPercent =
    recommendEntries.length > 0
      ? Math.round(
          (recommendEntries.filter((r) => r.wouldRecommend).length /
            recommendEntries.length) *
            100
        )
      : null;

  return {
    restaurant,
    stats: {
      average: Number((agg._avg.rating ?? 0).toFixed(1)),
      count: agg._count.id,
      recommendPercent,
      distribution,
    },
    reviews: parsedReviews,
  };
}
