import React from "react";
import { notFound } from "next/navigation";
import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import { getPublicBookingInfo } from "@/services/booking.service";
import { PublicBookingPage } from "@/features/bookings/PublicBookingPage";

export const instant = false;

export default async function BookRestaurantPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialData = await getPublicBookingInfo(slug).catch(() => notFound());

  return (
    <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ slug })}`} closeWhenHidden>
      <PublicBookingPage initialData={initialData} />
    </RealtimeProvider>
  );
}
