import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { listKitchenStations } from "@/services/kitchen.service";
import { listRestaurantOrders } from "@/services/operations.service";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { KitchenBoard } from "@/features/roles/KitchenBoard";
import { KitchenStationsManager } from "@/features/kitchen/KitchenStationsManager";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function KitchenStationsContent() {
  const session = await requirePageAccess("/dashboard/kitchen");
  const canManage = session.role === "OWNER" || session.role === "MANAGER";

  let stations: Awaited<ReturnType<typeof listKitchenStations>> | null = null;
  let orders: Awaited<ReturnType<typeof listRestaurantOrders>> = [];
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
      const [stationsData, ordersData, settings] = await Promise.all([
        listKitchenStations(session.restaurantId),
        listRestaurantOrders(session.restaurantId, session),
        getRestaurantSettings(session.restaurantId),
      ]);
      stations = stationsData;
      orders = ordersData;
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
    } catch (error) {
      logError("KITCHEN_PAGE_FALLBACK", error);
      dbFailed = true;
    }
  }

  if (!stations) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load saved kitchen stations because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <KitchenStationsManager
          initialStations={[]}
          initialOrders={[]}
          canManage={canManage}
        />
      </>
    );
  }

  // Cooks work from the ticket board; station setup is for managers.
  if (!canManage) return <KitchenBoard tickets={orders} />;

  return (
    <KitchenStationsManager
      initialStations={stations}
      initialOrders={orders}
      canManage={canManage}
      restaurantInfo={restaurantInfo ?? undefined}
    />
  );
}

export default function KitchenPage() {
  return (
    <Suspense
      fallback={<PageSkeleton layout="cards" />}
    >
      <KitchenStationsContent />
    </Suspense>
  );
}
