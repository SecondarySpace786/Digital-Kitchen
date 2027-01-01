import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { listPaymentsAndBills } from "@/services/operations.service";
import { PaymentsManager } from "@/features/payments/PaymentsManager";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function PaymentsContent() {
  const session = await requirePageAccess("/dashboard/payments");

  let data: Awaited<ReturnType<typeof listPaymentsAndBills>> | null = null;
  let currency = "USD";
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [settings, result] = await Promise.all([
        getRestaurantSettings(session.restaurantId),
        listPaymentsAndBills(session.restaurantId, session),
      ]);
      currency = settings.currency;
      data = result;
    } catch (error) {
      logError("PAYMENTS_PAGE_FALLBACK", error);
      dbFailed = true;
    }
  }

  if (!data) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load payments because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <PaymentsManager
          initialBills={[]}
          initialPayments={[]}
          currency="USD"
        />
      </>
    );
  }

  return (
    <PaymentsManager
      initialBills={data.bills}
      initialPayments={data.payments}
      currency={currency}
    />
  );
}

export default function PaymentsModulePage() {
  return (
    <Suspense
      fallback={<PageSkeleton layout="table" />}
    >
      <PaymentsContent />
    </Suspense>
  );
}
