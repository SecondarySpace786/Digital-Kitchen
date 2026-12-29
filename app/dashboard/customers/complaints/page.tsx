import React, { Suspense } from "react";
import { requirePageAccess } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { ComplaintsWorkspace } from "@/features/customers/ComplaintsWorkspace";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function ComplaintsContent() {
  const session = await requirePageAccess("/dashboard/customers/complaints");
  let currency = "PKR";

  if (session.restaurantId) {
    try {
      const settings = await getRestaurantSettings(session.restaurantId);
      currency = settings.currency;
    } catch {
      // fallback currency
    }
  }

  return <ComplaintsWorkspace currency={currency} />;
}

export default function ComplaintsPage() {
  return (
    <Suspense fallback={<PageSkeleton stats={6} layout="panels" />}>
      <ComplaintsContent />
    </Suspense>
  );
}
