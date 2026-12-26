import { contactEmail } from "@/lib/employee";
import React, { Suspense } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { requireTenantPageSession } from "@/lib/tenant";

function DashboardShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-[#f8f7f4]">
      <div className="hidden lg:block w-68 border-r border-zinc-200 bg-white p-4">
        <div className="h-10 w-36 animate-pulse rounded-xl bg-zinc-100" />
        <div className="mt-6 space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-10 w-full animate-pulse rounded-xl bg-zinc-100"
            />
          ))}
        </div>
      </div>
      <div className="flex-1 p-6">
        <div className="h-12 w-full animate-pulse rounded-2xl bg-white border border-zinc-200" />
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl bg-white border border-zinc-200"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

async function AuthenticatedDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireTenantPageSession();

  return (
    <DashboardShell
      userName={session.name}
      userEmail={contactEmail(session.email)}
      viewer={{ role: session.role, permissions: session.permissions }}
      previewLabel={session.previewLabel}
      restaurantName={session.restaurantName}
      restaurantSlug={session.restaurantSlug}
      title="Restaurant Operations"
    >
      {children}
    </DashboardShell>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardShellSkeleton />}>
      <AuthenticatedDashboardLayout>{children}</AuthenticatedDashboardLayout>
    </Suspense>
  );
}
