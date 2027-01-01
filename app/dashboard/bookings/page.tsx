import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { listRestaurantBookings } from "@/services/booking.service";
import { BookingsManager } from "@/features/bookings/BookingsManager";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function BookingsContent() {
  const session = await requirePageAccess("/dashboard/bookings");

  let bookings: Awaited<ReturnType<typeof listRestaurantBookings>> | null =
    null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      bookings = await listRestaurantBookings(session.restaurantId);
    } catch (error) {
      logError("BOOKINGS_PAGE_FALLBACK", error);
      dbFailed = true;
    }
  }

  if (!bookings) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load bookings because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <BookingsManager
          restaurantSlug={session.restaurantSlug ?? "workspace"}
          restaurantName={session.restaurantName ?? "Smart Restaurant OS"}
          initialBookings={[]}
        />
      </>
    );
  }

  return (
    <BookingsManager
      restaurantSlug={session.restaurantSlug ?? "workspace"}
      restaurantName={session.restaurantName ?? "Smart Restaurant OS"}
      initialBookings={bookings}
    />
  );
}

export default function BookingsPage() {
  return (
    <Suspense
      fallback={<PageSkeleton stats={4} layout="cards" />}
    >
      <BookingsContent />
    </Suspense>
  );
}
