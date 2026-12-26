import React, { Suspense } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { requireSuperAdminPageSession } from "@/lib/tenant";
import { getSuperAdminPlatformOverview } from "@/services/dashboard.service";
import { AdminOverview } from "@/features/admin/AdminOverview";

async function AdminAuthenticatedContent() {
  const session = await requireSuperAdminPageSession();
  const data = await getSuperAdminPlatformOverview();

  return (
    <DashboardShell
      userName={session.name}
      userEmail={session.email}
      userId={session.userId}
      viewer={{ role: session.role, permissions: session.permissions }}
      restaurantName={null}
      restaurantSlug={null}
      variant="admin"
      title="Platform Super Admin"
    >
      <AdminOverview
        metrics={data.metrics}
        restaurants={data.restaurants}
      />
    </DashboardShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8f7f4] p-8">
          <div className="h-32 skeleton rounded-2xl bg-white border border-zinc-200" />
        </div>
      }
    >
      <AdminAuthenticatedContent />
    </Suspense>
  );
}
