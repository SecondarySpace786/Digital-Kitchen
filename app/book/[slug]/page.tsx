import type { Metadata } from "next";
import React from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import { getPublicBookingInfo } from "@/services/booking.service";
import { PublicBookingPage } from "@/features/bookings/PublicBookingPage";
import { BranchNotice } from "@/features/public-site/BranchNotice";
import { ProfileLink } from "@/features/public-site/parts";
import { NOT_LISTED, restaurantMetadata } from "@/lib/seo/metadata";
import { searchablePages } from "@/lib/seo/visibility";
import { getPublicVenue } from "@/services/seo/public-profile.service";

export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await connection();
  const venue = await getPublicVenue((await params).slug);
  return venue ? restaurantMetadata("book", venue, searchablePages(venue.facts).book) : NOT_LISTED;
}

export default async function BookRestaurantPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialData = await getPublicBookingInfo(slug).catch(() => notFound());

  const venue = await getPublicVenue(slug);

  return (
    <>
      <BranchNotice venue={venue} />
      <main>
        <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ slug })}`} closeWhenHidden>
          <PublicBookingPage initialData={initialData} />
        </RealtimeProvider>
      </main>
      <ProfileLink venue={venue} />
    </>
  );
}
