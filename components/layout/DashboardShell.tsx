"use client";

import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { PageLoader } from "@/components/motion/PageLoader";
import { setMotionOwner } from "@/components/motion/motionStore";
import { NavigationProvider } from "@/components/navigation/NavigationProvider";
import { PageTabs } from "@/components/navigation/PageTabs";
import { useUnsavedGuard } from "@/components/navigation/unsaved";
import type { Place } from "@/features/organization/BranchSwitcher";
import { setTabBranch } from "@/lib/organization/tab-branch";
import { can, type AccessSubject } from "@/lib/access";
import { AttentionProvider } from "@/features/complaints/Attention";
import { Sidebar } from "@/components/layout/Sidebar";
import { useSidebarCollapsed } from "@/components/layout/useSidebarCollapsed";
import { Header } from "@/components/layout/Header";
import { DashboardFooter } from "@/components/layout/DashboardFooter";
import dynamic from "next/dynamic";

import { AccessWatcher } from "@/components/realtime/AccessWatcher";
import { AppUpdateNotice } from "@/features/sync/AppUpdateNotice";
import { OfflineRuntime } from "@/features/sync/OfflineRuntime";
import { PreviewBanner } from "@/components/layout/PreviewBanner";
import { DemoModeBanner } from "@/components/layout/DemoModeBanner";

const DashboardAiAssistant = dynamic(() => import("@/features/ai/AiAssistant").then((m) => m.AiAssistant), { ssr: false });

interface DashboardShellProps {
  children: React.ReactNode;
  userName: string;
  userEmail: string;
  userId: string;
  restaurantId?: string | null;
  viewer: AccessSubject;
  previewLabel?: string;
  /** Set for people who work in several branches. */
  place?: Place | null;
  roleLabel?: string;
  /** Stands for what this person may see now. */
  accessKey?: string;
  restaurantName: string | null;
  restaurantSlug: string | null;
  variant?: "restaurant" | "admin";
  title?: string;
  initialCollapsed?: boolean;
  /** Null when favourites cannot be stored on the server. */
  storedFavourites?: string[] | null;
}

export function DashboardShell({
  children,
  userName,
  userEmail,
  userId,
  restaurantId = null,
  viewer,
  previewLabel,
  place = null,
  roleLabel,
  accessKey,
  restaurantName,
  restaurantSlug,
  variant = "restaurant",
  title,
  initialCollapsed,
  storedFavourites = null,
}: DashboardShellProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  useEffect(() => setMotionOwner(userId), [userId]);
  useUnsavedGuard();
  // Runs before the effects of the screens inside, which already load data.
  useLayoutEffect(() => {
    if (variant !== "restaurant") return;
    setTabBranch(restaurantId);
    return () => setTabBranch(null);
  }, [restaurantId, variant]);

  return (
    <RealtimeProvider key={restaurantId}>
    <NavigationProvider viewer={viewer} variant={variant} userId={userId} workspace={restaurantSlug} storedFavourites={storedFavourites}>
    <div className="flex min-h-screen bg-[#f8f7f4] text-zinc-900">
      <Sidebar
        restaurantName={restaurantName}
        restaurantSlug={restaurantSlug}
        viewer={viewer}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={closeMobile}
        variant={variant}
        place={place}
        userId={userId}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {accessKey && <AccessWatcher accessKey={accessKey} />}
        {variant === "restaurant" && <OfflineRuntime userId={userId} restaurantId={previewLabel ? null : restaurantId} role={viewer.role} />}
        <AppUpdateNotice />
        {variant === "restaurant" && <DemoModeBanner restaurantSlug={restaurantSlug} />}
        {previewLabel && <PreviewBanner label={previewLabel} />}
        <Header
          title={title}
          userName={userName}
          userEmail={userEmail}
          viewer={viewer}
          roleLabel={roleLabel}
          variant={variant}
          onOpenMobileSidebar={() => setMobileOpen(true)}
        />
        <div className="relative flex flex-1 flex-col">
          <PageLoader />
          <PageTabs />
          <main data-page-content className="flex-1 px-4 pt-6 pb-16 sm:px-6 lg:px-8">{variant === "restaurant" ? <AttentionProvider viewer={viewer}>{children}</AttentionProvider> : children}</main>
        </div>
        {variant === "restaurant" && (
          <DashboardFooter
            restaurantName={restaurantName}
            restaurantSlug={restaurantSlug}
          />
        )}
      </div>
      {variant === "restaurant" && can(viewer, "ai.use") && (
        <DashboardAiAssistant key={`${restaurantSlug}:${userId}:${previewLabel ?? ""}`} restaurantName={restaurantName} viewer={viewer} />
      )}
    </div>
    </NavigationProvider>
    </RealtimeProvider>
  );
}
