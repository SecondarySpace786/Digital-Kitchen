import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { getDashboardRestaurantReviews } from "@/services/reviews.service";
import { PublicReviewsPage } from "@/features/reviews/PublicReviewsPage";
import { ComplaintsManagerPanel } from "@/features/reviews/ComplaintsManagerPanel";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function DashboardReviewsContent() {
  const session = await requirePageAccess("/dashboard/reviews");

  let data: Awaited<ReturnType<typeof getDashboardRestaurantReviews>> | null =
    null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      data = await getDashboardRestaurantReviews(session.restaurantId);
    } catch (error) {
      console.warn("[DASHBOARD_REVIEWS_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!data) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load guest reviews because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <PublicReviewsPage
          isDashboard
          restaurant={{
            id: "pin-workspace",
            name: session.restaurantName ?? "Smart Restaurant OS",
            slug: session.restaurantSlug ?? "workspace",
            description: null,
            address: null,
            phone: null,
            openingTime: null,
            closingTime: null,
            openingDays: null,
            publicReviewsEnabled: true,
            reviewsPerPage: 6,
          }}
          stats={{
            average: 0,
            count: 0,
            recommendPercent: null,
            distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0 })),
          }}
          reviews={[]}
        />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <PublicReviewsPage
        isDashboard
        restaurant={data.restaurant}
        stats={data.stats}
        reviews={data.reviews}
      />
      <ComplaintsManagerPanel />
    </div>
  );
}

export default function DashboardReviewsPage() {
  return (
    <Suspense
      fallback={<PageSkeleton layout="panels" />}
    >
      <DashboardReviewsContent />
    </Suspense>
  );
}
