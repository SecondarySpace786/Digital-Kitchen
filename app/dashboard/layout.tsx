import { canVisit } from "@/lib/access";
import { accessKey } from "@/lib/access-key";
import { contactEmail } from "@/lib/employee";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { appMetadata, appViewport } from "@/lib/offline/app-metadata";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { requireTenantPageSession } from "@/lib/tenant";
import { SIDEBAR_COOKIE } from "@/lib/navigation/sidebar-cookie";
import { prisma } from "@/lib/prisma";
import { loadStaff } from "@/lib/viewer";
import { reachableBranches } from "@/services/organization/access.service";
import { readFavourites } from "@/services/navigation.service";
import { IdleLock } from "@/features/security/IdleLock";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

export const metadata: Metadata = appMetadata;
export const viewport = appViewport;

function DashboardShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-[#f8f7f4]">
      <div className="hidden lg:block w-68 border-r border-zinc-200 bg-white p-4">
        <div className="h-10 w-36 skeleton rounded-xl bg-zinc-100" />
        <div className="mt-6 space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-10 w-full skeleton rounded-xl bg-zinc-100"
            />
          ))}
        </div>
      </div>
      <div className="flex-1 p-6">
        <PageSkeleton stats={4} layout="panels" />
      </div>
    </div>
  );
}

async function readIdleLockMinutes(restaurantId: string | null) {
  if (!restaurantId) return 0;
  const restaurant = await prisma.restaurant
    .findUnique({ where: { id: restaurantId }, select: { idleLockMinutes: true } })
    .catch(() => null);
  return restaurant?.idleLockMinutes ?? 0;
}

/** Somebody with a single branch never sees anything about branches. */
async function placeOf(session: Awaited<ReturnType<typeof requireTenantPageSession>>) {
  if (!session.organizationId || session.previewLabel) return null;
  const staff = await loadStaff(session.userId);
  const branches = await reachableBranches(session.userId, staff?.restaurant?.id ?? null);
  return branches.length > 1 && session.restaurantId
    ? { branchId: session.restaurantId, branchName: session.restaurantName ?? "", organizationName: session.organizationName ?? "", isWarehouse: session.branchKind === "WAREHOUSE", headOffice: canVisit({ ...session }, "/dashboard/organization") }
    : null;
}

async function AuthenticatedDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireTenantPageSession();
  const [place, idleLockMinutes, storedFavourites, jar] = await Promise.all([
    placeOf(session),
    readIdleLockMinutes(session.restaurantId),
    readFavourites(session),
    cookies(),
  ]);

  return (
    <DashboardShell
      userName={session.name}
      userEmail={contactEmail(session.email)}
      userId={session.userId}
      restaurantId={session.restaurantId}
      viewer={{ role: session.role, permissions: session.permissions, org: session.org, branchKind: session.branchKind, landing: session.landing }}
      place={place}
      roleLabel={session.roleLabel}
      previewLabel={session.previewLabel}
      accessKey={accessKey(session)}
      restaurantName={session.restaurantName}
      restaurantSlug={session.restaurantSlug}
      title="Restaurant Operations"
      initialCollapsed={jar.get(SIDEBAR_COOKIE)?.value === "1"}
      storedFavourites={storedFavourites}
    >
      {children}
      {session.authMode === "traditional" && <IdleLock minutes={idleLockMinutes} />}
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
