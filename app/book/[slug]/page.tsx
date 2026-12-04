
import React from "react";
import { notFound } from "next/navigation";
import { getPublicBookingInfo } from "@/services/booking.service";
import { PublicBookingPage } from "@/features/bookings/PublicBookingPage";

export const instant = false;

export default async function BookRestaurantPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  try {
    const initialData = await getPublicBookingInfo(slug);
    return <PublicBookingPage initialData={initialData} />;
  } catch {
    notFound();
  }
}
