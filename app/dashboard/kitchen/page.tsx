import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { listKitchenStations } from "@/services/kitchen.service";
import { listRestaurantOrders } from "@/services/operations.service";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { KitchenStationsManager } from "@/features/kitchen/KitchenStationsManager";

async function KitchenStationsContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "KITCHEN",
  ]);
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
        listRestaurantOrders(session.restaurantId),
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
      console.warn("[KITCHEN_PAGE_FALLBACK]", error);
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
      fallback={
        <div className="h-48 animate-pulse rounded-2xl bg-white border border-zinc-200" />
      }
    >
      <KitchenStationsContent />
    </Suspense>
  );
}
