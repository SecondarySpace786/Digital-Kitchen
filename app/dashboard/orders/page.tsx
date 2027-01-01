import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { listRestaurantOrders } from "@/services/operations.service";
import { LiveOrdersManager } from "@/features/orders/LiveOrdersManager";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function OrdersContent() {
  const session = await requirePageAccess("/dashboard/orders");

  let orders: Awaited<ReturnType<typeof listRestaurantOrders>> | null = null;
  let currency = "USD";
  let restaurantInfo: {
    name: string;
    address: string | null;
    phone: string | null;
    currency: string;
    openingTime: string | null;
    closingTime: string | null;
    openingDays: string | null;
    taxLabel: string | null;
    taxRegistrationNumber: string | null;
    receiptFooterNote: string | null;
    showWifiOnBill: boolean;
    wifiSsid: string | null;
    wifiPassword: string | null;
  } | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [settings, rows] = await Promise.all([
        getRestaurantSettings(session.restaurantId),
        listRestaurantOrders(session.restaurantId, session),
      ]);
      currency = settings.currency;
      restaurantInfo = {
        name: settings.name,
        address: settings.address,
        phone: settings.phone,
        currency: settings.currency,
        openingTime: settings.openingTime,
        closingTime: settings.closingTime,
        openingDays: settings.openingDays,
        taxLabel: settings.taxLabel,
        taxRegistrationNumber: settings.taxRegistrationNumber,
        receiptFooterNote: settings.receiptFooterNote,
        showWifiOnBill: settings.showWifiOnBill,
        wifiSsid: settings.wifiSsid,
        wifiPassword: settings.wifiPassword,
      };
      orders = rows;
    } catch (error) {
      logError("ORDERS_PAGE_FALLBACK", error);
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

  return (
    <LiveOrdersManager
      initialOrders={orders}
      currency={currency}
      restaurantInfo={restaurantInfo ?? undefined}
    />
  );
}

export default function OrdersModulePage() {
  return (
    <Suspense
      fallback={<PageSkeleton layout="cards" />}
    >
      <OrdersContent />
    </Suspense>
  );
}
