import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { AccountSecurity } from "@/features/security/AccountSecurity";
import { canVisit } from "@/lib/access";
import { settingsHref, SETTINGS_HREF } from "@/lib/navigation/items";
import { requireTenantPageSession } from "@/lib/tenant";

async function SecurityContent() {
  if (canVisit(await requireTenantPageSession(), SETTINGS_HREF)) redirect(settingsHref("security"));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-zinc-900">Account Security</h1>
        <p className="text-xs text-zinc-500">Two-factor sign-in, your devices and sign-in history.</p>
      </div>
      <AccountSecurity />
    </div>
  );
}

export default function SecurityPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <SecurityContent />
    </Suspense>
  );
}
