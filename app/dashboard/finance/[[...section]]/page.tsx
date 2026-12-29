import React, { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { FinanceScreen } from "@/features/finance/FinanceScreen";
import { can, canVisit, PAGE_RULES } from "@/lib/access";
import { settingsHref, SETTINGS_HREF } from "@/lib/navigation/items";
import { PERMISSION_DEFINITIONS } from "@/lib/rbac";
import { requirePageAccess } from "@/lib/tenant";
import { settingsOf } from "@/services/finance/ledger.service";
import { getRestaurantSettings } from "@/services/restaurant.service";

interface Props {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function FinanceContent({ params, searchParams }: Props) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  const name = (section ?? []).join("/");
  const hrefOf = (s: string) => (s ? `/dashboard/finance/${s}` : "/dashboard/finance");
  if (!PAGE_RULES[hrefOf(name)]) notFound();

  const session = await requirePageAccess(hrefOf(name));
  if (name === "settings" && canVisit(session, SETTINGS_HREF)) redirect(settingsHref("finance"));
  if (!session.restaurantId) return <p className="text-sm text-zinc-500">Finance needs a restaurant workspace.</p>;
  const [{ currency }, settings] = await Promise.all([getRestaurantSettings(session.restaurantId), settingsOf(session.restaurantId)]);

  if (!settings?.activatedAt && name !== "settings") {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h1 className="text-xl font-bold text-zinc-900">Finance is not switched on yet</h1>
        <p className="mt-1 text-sm text-zinc-500">The owner reviews existing records and activates the books first.</p>
        {can(session, "finance.settings") && <Link href="/dashboard/finance/settings" className="mt-3 inline-block text-sm font-semibold text-amber-700 hover:underline">Open Financial Settings</Link>}
      </div>
    );
  }

  return (
    <FinanceScreen
      section={name}
      currency={currency}
      permissions={PERMISSION_DEFINITIONS.map((p) => p.key).filter((key) => can(session, key))}
      params={Object.fromEntries(Object.entries(query).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])))}
    />
  );
}

export default function FinancePage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FinanceContent {...props} />
    </Suspense>
  );
}
