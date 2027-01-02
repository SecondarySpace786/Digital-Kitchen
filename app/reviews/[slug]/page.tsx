import type { Metadata } from "next";
import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getPublicRestaurantReviews } from "@/services/reviews.service";
import { PublicReviewsPage } from "@/features/reviews/PublicReviewsPage";
import { BranchNotice } from "@/features/public-site/BranchNotice";
import { ProfileLink } from "@/features/public-site/parts";
import { NOT_LISTED, restaurantMetadata } from "@/lib/seo/metadata";
import { searchablePages } from "@/lib/seo/visibility";
import { getPublicVenue } from "@/services/seo/public-profile.service";

async function ReviewsContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; token?: string }>;
}) {
  await connection();
  const [{ slug }, query] = await Promise.all([params, searchParams]);

  let data: Awaited<ReturnType<typeof getPublicRestaurantReviews>>;
  try {
    data = await getPublicRestaurantReviews(slug);
  } catch {
    notFound();
  }

  const venue = await getPublicVenue(slug);
  return (
    <>
      <BranchNotice venue={venue} />
      <main>
        <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ slug })}`} closeWhenHidden>
          <PublicReviewsPage
            restaurant={data.restaurant}
            stats={data.stats}
            reviews={data.reviews}
            backFrom={query.from}
            backToken={query.token}
          />
        </RealtimeProvider>
      </main>
      <ProfileLink venue={venue} />
    </>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await connection();
  const venue = await getPublicVenue((await params).slug);
  return venue ? restaurantMetadata("reviews", venue, searchablePages(venue.facts).reviews) : NOT_LISTED;
}

export default function RestaurantReviewsRoute({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; token?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8f7f4] px-4 py-8">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="h-44 skeleton rounded-3xl border border-zinc-200 bg-white" />
            <div className="h-64 skeleton rounded-3xl border border-zinc-200 bg-white" />
          </div>
        </div>
      }
    >
      <ReviewsContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
