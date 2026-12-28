import "server-only";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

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

function parseStructuredReviewComment(raw: string | null): {
  writtenComment: string | null;
  foodRating: number | null;
  serviceRating: number | null;
  ambienceRating: number | null;
  valueRating: number | null;
  tags: string[];
  wouldRecommend: boolean | null;
} {
  if (!raw?.trim()) {
    return {
      writtenComment: null,
      foodRating: null,
      serviceRating: null,
      ambienceRating: null,
      valueRating: null,
      tags: [],
      wouldRecommend: null,
    };
  }

  const bracketMatch = raw.match(/\[([^\]]+)\]\s*$/);
  const writtenComment = bracketMatch
    ? raw.slice(0, bracketMatch.index).trim() || null
    : raw.trim();

  let foodRating: number | null = null;
  let serviceRating: number | null = null;
  let ambienceRating: number | null = null;
  let valueRating: number | null = null;
  let tags: string[] = [];
  let wouldRecommend: boolean | null = null;

  if (bracketMatch) {
    const parts = bracketMatch[1].split("·").map((p) => p.trim());
    for (const part of parts) {
      const foodM = part.match(/^Food:\s*(\d)\/5$/i);
      if (foodM) foodRating = Number(foodM[1]);

      const serviceM = part.match(/^Service:\s*(\d)\/5$/i);
      if (serviceM) serviceRating = Number(serviceM[1]);

      const ambienceM = part.match(/^Ambience:\s*(\d)\/5$/i);
      if (ambienceM) ambienceRating = Number(ambienceM[1]);

      const valueM = part.match(/^Value:\s*(\d)\/5$/i);
      if (valueM) valueRating = Number(valueM[1]);

      const tagsM = part.match(/^Tags:\s*(.+)$/i);
      if (tagsM) {
        tags = tagsM[1]
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      }

      const recM = part.match(/^Would Recommend:\s*(Yes|No)$/i);
      if (recM) wouldRecommend = recM[1].toLowerCase() === "yes";
    }
  }

  return {
    writtenComment,
    foodRating,
    serviceRating,
    ambienceRating,
    valueRating,
    tags,
    wouldRecommend,
  };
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
