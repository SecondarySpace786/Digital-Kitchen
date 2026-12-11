import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { listRestaurantCustomers } from "@/services/customer.service";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { CustomersManager } from "@/features/customers/CustomersManager";

async function CustomersContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "CASHIER",
    "WAITER",
  ]);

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
    <CustomersManager
      currency={currency}
      initialCustomers={customers}
      pageSize={pageSize}
    />
  );
}

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        </div>
      }
    >
      <CustomersContent />
    </Suspense>
  );
}
