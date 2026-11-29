import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { listRestaurantOrders } from "@/services/operations.service";
import { LiveOrdersManager } from "@/features/orders/LiveOrdersManager";

async function OrdersContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "WAITER",
    "KITCHEN",
    "CASHIER",
  ]);

  let orders: Awaited<ReturnType<typeof listRestaurantOrders>> | null = null;
  let currency = "USD";
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [settings, rows] = await Promise.all([
        getRestaurantSettings(session.restaurantId),
        listRestaurantOrders(session.restaurantId),
      ]);
      currency = settings.currency;
      orders = rows;
    } catch (error) {
      console.warn("[ORDERS_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!orders) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load live orders because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <LiveOrdersManager initialOrders={[]} currency="USD" />
      </>
    );
  }

  return <LiveOrdersManager initialOrders={orders} currency={currency} />;
}

export default function OrdersModulePage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl bg-white border border-zinc-200" />
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
