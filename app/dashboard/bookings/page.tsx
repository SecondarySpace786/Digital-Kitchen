import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { listRestaurantBookings } from "@/services/booking.service";
import { BookingsManager } from "@/features/bookings/BookingsManager";

async function BookingsContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "WAITER",
  ]);

  let bookings: Awaited<ReturnType<typeof listRestaurantBookings>> | null =
    null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      bookings = await listRestaurantBookings(session.restaurantId);
    } catch (error) {
      console.warn("[BOOKINGS_PAGE_FALLBACK]", error);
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
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        </div>
      }
    >
      <BookingsContent />
    </Suspense>
  );
}
