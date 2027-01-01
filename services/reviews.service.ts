import "server-only";
import { cachedFor } from "@/lib/tenant-cache";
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

const ANONYMOUS = "Verified Diner";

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

  const page = await buildRestaurantReviewsPayload(restaurant);
  if (!restaurant.publicReviewsEnabled) return { ...page, reviews: [] };
  return { ...page, reviews: page.reviews.map((r) => ({ ...r, guestName: r.guestName === ANONYMOUS ? r.guestName : r.guestName.split(" ")[0] })) };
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

  const [reviews, agg, stars, answers] = await Promise.all([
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
    prisma.review.groupBy({ by: ["rating"], where: { restaurantId: restaurant.id }, _count: { id: true } }),
    // The figures cover every review, although only the latest are listed.
    cachedFor(restaurant.id, "review-answers", 5 * 60_000, async () =>
      (await prisma.review.findMany({ where: { restaurantId: restaurant.id, comment: { contains: "recommend", mode: "insensitive" } }, select: { comment: true } }))
        .map((r) => parseStructuredReviewComment(r.comment).wouldRecommend)
        .filter((answer) => answer !== null)),
  ]);

  const parsedReviews: ParsedReviewDetail[] = reviews.map((r) => {
    const parsed = parseStructuredReviewComment(r.comment);
    return {
      id: r.id,
      rating: r.rating,
      guestName: r.customer?.name ?? ANONYMOUS,
      tableNumber: r.table?.number ?? null,
      createdAt: r.createdAt.toISOString(),
      ...parsed,
    };
  });

  const distribution = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: stars.find((s) => s.rating === star)?._count.id ?? 0,
  }));

  const recommendPercent = answers.length ? Math.round((answers.filter(Boolean).length / answers.length) * 100) : null;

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
