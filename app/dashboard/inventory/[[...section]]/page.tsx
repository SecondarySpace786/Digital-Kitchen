import React, { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { InventoryScreen } from "@/features/inventory/InventoryScreen";
import { can, canVisit, PAGE_RULES } from "@/lib/access";
import { settingsHref, SETTINGS_HREF } from "@/lib/navigation/items";
import { PERMISSION_DEFINITIONS } from "@/lib/rbac";
import { requirePageAccess } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";

interface Props {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function InventoryContent({ params, searchParams }: Props) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  const name = (section ?? []).join("/");
  const href = name ? `/dashboard/inventory/${name}` : "/dashboard/inventory";
  if (!PAGE_RULES[href]) notFound();

  const session = await requirePageAccess(href);
  if (name === "settings" && canVisit(session, SETTINGS_HREF)) redirect(settingsHref("inventory"));
  if (!session.restaurantId) return <p className="text-sm text-zinc-500">Inventory needs a restaurant workspace.</p>;
  const { currency } = await getRestaurantSettings(session.restaurantId);

  return (
    <InventoryScreen
      section={name}
      currency={currency}
      permissions={PERMISSION_DEFINITIONS.map((p) => p.key).filter((key) => can(session, key))}
      params={Object.fromEntries(Object.entries(query).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])))}
    />
  );
}

export default function InventoryPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <InventoryContent {...props} />
    </Suspense>
  );
}
