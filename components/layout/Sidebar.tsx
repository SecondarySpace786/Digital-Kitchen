"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Store,
  X,
  Utensils,
} from "lucide-react";
import { Navigation } from "@/components/layout/Navigation";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { useConnectionStatus } from "@/components/realtime/hooks";
import { connectionLabel, LiveStatusDot } from "@/components/ui/LiveStatusDot";
import type { AccessSubject } from "@/lib/access";
import { cn } from "@/lib/utils";
import { getRoleLandingRoute } from "@/lib/rbac";

interface SidebarProps {
  restaurantName: string | null;
  restaurantSlug: string | null;
  viewer: AccessSubject;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  variant?: "restaurant" | "admin";
}

function WorkspaceCard({
  restaurantName,
  variant,
}: Pick<SidebarProps, "restaurantName" | "variant">) {
  const isAdmin = variant === "admin";
  const status = useConnectionStatus();

  return (
    <div className="mx-3 mt-4 shrink-0 rounded-xl border border-zinc-200/80 bg-[#f8f7f4] p-3 transition-opacity duration-200 starting:opacity-0">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
          <Store className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-zinc-900">
            {isAdmin ? "Super Admin Workspace" : restaurantName ?? "My Restaurant"}
          </p>
          <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <LiveStatusDot status={status} className="h-1.5 w-1.5" />
            <span className="truncate">
              {isAdmin && status === "connected" ? "Global SaaS Scope" : connectionLabel(status)}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

function OnlineStoreLink({
  slug,
  collapsed,
  onNavigate,
}: {
  slug: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className={cn("shrink-0 border-t border-zinc-100 p-3", collapsed && "px-2")}>
      <Link
        href={`/delivery/${slug}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onNavigate}
        title={collapsed ? "Open online store" : undefined}
        aria-label="Open online store (opens in a new tab)"
        className={cn(
          "flex h-10 items-center justify-between gap-3 rounded-xl px-3 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:text-zinc-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500",
          collapsed && "justify-center px-2"
        )}
      >
        {!collapsed && <span className="truncate">Open online store</span>}
        <ExternalLink className="h-4 w-4 shrink-0" />
      </Link>
    </div>
  );
}

export function Sidebar({
  restaurantName,
  restaurantSlug,
  viewer,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  variant = "restaurant",
}: SidebarProps) {
  const pathname = usePathname();
  const scrollRef = useRef<HTMLDivElement>(null);
  // A link to a page the viewer cannot open makes the router prefetch redirects forever.
  const homeHref = viewer ? getRoleLandingRoute(viewer.role) : "/dashboard";

  useEffect(() => {
    scrollRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-white border-r border-zinc-200">
      {/* Brand header */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-4",
          !isMobile && collapsed && "justify-center px-2"
        )}
      >
        <Link
          href={variant === "admin" ? "/admin" : homeHref}
          className="flex items-center gap-2.5 min-w-0"
          onClick={isMobile ? onCloseMobile : undefined}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shadow-xs">
            <Utensils className="h-4.5 w-4.5" />
          </div>
          {(isMobile || !collapsed) && (
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-zinc-900 truncate">
                TableOS
              </p>
              <p className="text-[11px] font-medium text-zinc-500 truncate">
                {variant === "admin" ? "Platform Control" : "Restaurant OS"}
              </p>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation drawer"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {(isMobile || !collapsed) && (
        <WorkspaceCard restaurantName={restaurantName} variant={variant} />
      )}

      <div
        ref={isMobile ? undefined : scrollRef}
        className={cn(
          "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain scroll-smooth px-3 py-4 [scrollbar-color:rgb(113_113_122/0.3)_transparent] [scrollbar-width:thin]",
          !isMobile && collapsed && "px-2"
        )}
      >
        <Navigation
          viewer={viewer}
          collapsed={!isMobile && collapsed}
          onNavigate={isMobile ? onCloseMobile : undefined}
          variant={variant}
        />
      </div>

      {variant === "restaurant" && restaurantSlug && (
        <OnlineStoreLink
          slug={restaurantSlug}
          collapsed={!isMobile && collapsed}
          onNavigate={isMobile ? onCloseMobile : undefined}
        />
      )}
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={cn(
          "hidden lg:block shrink-0 transition-[width] duration-200 ease-out",
          collapsed ? "w-20" : "w-68"
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      <MobileDrawer open={mobileOpen} onClose={onCloseMobile}>
        {sidebarContent(true)}
      </MobileDrawer>
    </>
  );
}
