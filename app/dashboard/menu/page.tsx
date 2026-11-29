import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { listKitchenStations } from "@/services/kitchen.service";
import {
  listComboDeals,
  listMenuCategories,
  listMenuItems,
} from "@/services/menu.service";
import { MenuManager } from "@/features/menu/MenuManager";

async function MenuContent() {
  const session = await requireTenantPageSession(["OWNER", "MANAGER"]);

  let menuData: {
    currency: string;
    categories: Awaited<ReturnType<typeof listMenuCategories>>;
    items: Awaited<ReturnType<typeof listMenuItems>>;
    combos: Awaited<ReturnType<typeof listComboDeals>>;
    stations: Awaited<ReturnType<typeof listKitchenStations>>;
  } | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [settings, categories, items, combos, stations] = await Promise.all([
        getRestaurantSettings(session.restaurantId),
        listMenuCategories(session.restaurantId),
        listMenuItems(session.restaurantId),
        listComboDeals(session.restaurantId),
        listKitchenStations(session.restaurantId),
      ]);
      menuData = {
        currency: settings.currency,
        categories,
        items,
        combos,
        stations,
      };
    } catch (error) {
      console.warn("[MENU_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!menuData) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load menu records because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <MenuManager
          currency="USD"
          initialCategories={[]}
          initialItems={[]}
          initialCombos={[]}
          stations={[]}
        />
      </>
    );
  }

  return (
    <MenuManager
      currency={menuData.currency}
      initialCategories={menuData.categories}
      initialItems={menuData.items}
      initialCombos={menuData.combos}
      stations={menuData.stations.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        color: s.color,
      }))}
    />
  );
}

export default function MenuPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl bg-white border border-zinc-200" />
      }
    >
      <MenuContent />
    </Suspense>
  );
}
