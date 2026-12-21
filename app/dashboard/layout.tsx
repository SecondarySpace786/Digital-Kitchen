import React, { Suspense } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { requireTenantPageSession } from "@/lib/tenant";

function DashboardShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-canvas">
      <div className="hidden w-64 shrink-0 bg-[var(--sidebar)] p-4 lg:block">
        <div className="h-8 w-28 rounded-lg bg-white/10" />
        <div className="mt-8 space-y-2">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-8 w-full rounded-lg bg-white/[0.06]" />
          ))}
        </div>
      </div>
      <div className="flex-1">
        <div className="h-16 border-b border-zinc-200/80" />
        <div className="p-4 sm:p-6 lg:p-8">
          <div className="skeleton h-9 w-64" />
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton h-32 rounded-2xl" />
            ))}
          </div>
          <div className="skeleton mt-4 h-72 rounded-2xl" />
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
      userEmail={session.email}
      role={session.role}
      restaurantName={session.restaurantName}
      restaurantSlug={session.restaurantSlug}
      title="Restaurant Operations"
      subtitle="Isolated tenant workspace"
      isPinMode={session.authMode === "pin"}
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
