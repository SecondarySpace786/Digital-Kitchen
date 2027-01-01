import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { customerDirectory, customerQuerySchema, EMPTY_DIRECTORY, type CustomerDirectory } from "@/services/customer.service";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { CustomersManager } from "@/features/customers/CustomersManager";
import { CxInsightsBar } from "@/features/customers/CxInsightsBar";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function CustomersContent({ searchParams }: { searchParams: Promise<{ view?: string; customer?: string }> }) {
  const session = await requirePageAccess("/dashboard/customers");
  const { view, customer } = await searchParams;
  if (view === "loyalty") redirect("/dashboard/loyalty");

  let currency = "USD";
  let pageSize = 6;
  let directory: CustomerDirectory | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const settings = await getRestaurantSettings(session.restaurantId);
      currency = settings.currency;
      pageSize = settings.reviewsPerPage || 6;
      directory = await customerDirectory(session.restaurantId, customerQuerySchema.parse({ size: pageSize, customer }));
    } catch (error) {
      logError("CUSTOMERS_PAGE_FALLBACK", error);
      dbFailed = true;
    }
  }

  if (!directory) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load customers because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <CustomersManager currency={currency} initialDirectory={EMPTY_DIRECTORY} />
      </>
    );
  }

  return (
    <>
      <CxInsightsBar currency={currency} />
      <CustomersManager
        currency={currency}
        initialDirectory={directory}
        pageSize={pageSize}
      />
    </>
  );
}

export default function CustomersPage({ searchParams }: { searchParams: Promise<{ view?: string; customer?: string }> }) {
  return (
    <Suspense
      fallback={<PageSkeleton stats={4} layout="cards" />}
    >
      <CustomersContent searchParams={searchParams} />
    </Suspense>
  );
}
