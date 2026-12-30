import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { listRestaurantCustomers } from "@/services/customer.service";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { CustomersManager } from "@/features/customers/CustomersManager";
import { CxInsightsBar } from "@/features/customers/CxInsightsBar";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function CustomersContent({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await requirePageAccess("/dashboard/customers");
  if ((await searchParams).view === "loyalty") redirect("/dashboard/loyalty");

  let currency = "USD";
  let pageSize = 6;
  let customers: Awaited<ReturnType<typeof listRestaurantCustomers>> | null =
    null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [settings, rows] = await Promise.all([
        getRestaurantSettings(session.restaurantId),
        listRestaurantCustomers(session.restaurantId),
      ]);
      currency = settings.currency;
      pageSize = settings.reviewsPerPage || 6;
      customers = rows;
    } catch (error) {
      console.warn("[CUSTOMERS_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!customers) {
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
        <CustomersManager currency={currency} initialCustomers={[]} />
      </>
    );
  }

  return (
    <>
      <CxInsightsBar currency={currency} />
      <CustomersManager
        currency={currency}
        initialCustomers={customers}
        pageSize={pageSize}
      />
    </>
  );
}

export default function CustomersPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  return (
    <Suspense
      fallback={<PageSkeleton stats={4} layout="cards" />}
    >
      <CustomersContent searchParams={searchParams} />
    </Suspense>
  );
}
