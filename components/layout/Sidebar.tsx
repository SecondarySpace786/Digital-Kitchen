"use client";

import React from "react";
import Link from "next/link";
import type { UserRole } from "@prisma/client";
import { ExternalLink, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { Navigation } from "@/components/layout/Navigation";
import { BrandMark, BrandWordmark } from "@/components/layout/BrandMark";
import { cn } from "@/lib/utils";

interface SidebarProps {
  restaurantName: string | null;
  restaurantSlug: string | null;
  role: UserRole;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  variant?: "restaurant" | "admin";
  isPinMode?: boolean;
}

/**
 * The ink rail. It stays dark in every theme so the working canvas reads as
 * the brightest surface and navigation recedes.
 */
export function Sidebar({
  restaurantName,
  restaurantSlug,
  role,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  variant = "restaurant",
  isPinMode = false,
}: SidebarProps) {
  const workspaceName =
    variant === "admin" ? "Platform control" : restaurantName ?? "My restaurant";
  const initial = workspaceName.trim().charAt(0).toUpperCase() || "R";

  const sidebarContent = (isMobile: boolean) => {
    const compact = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col bg-[var(--sidebar)] text-white">
        {/* Brand */}
        <div
          className={cn(
            "flex h-16 shrink-0 items-center justify-between px-4",
            compact && "justify-center px-0"
          )}
        >
          <Link
            href={variant === "admin" ? "/admin" : "/dashboard"}
            className="flex min-w-0 items-center gap-2.5 rounded-lg"
            aria-label="TableOS home"
          >
            <BrandMark />
            {!compact && <BrandWordmark className="text-white" />}
          </Link>
          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Workspace */}
        <div className={cn("px-3 pb-2", compact && "px-2")}>
          <div
            className={cn(
              "flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.04] p-2",
              compact && "justify-center p-1.5"
            )}
            title={compact ? workspaceName : undefined}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-sm font-semibold text-white">
              {initial}
            </span>
            {!compact && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-white">
                  {workspaceName}
                </p>
                <p className="flex items-center gap-1.5 text-[11px] text-white/50">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inset-0 rounded-full bg-emerald-400 animate-live-ping" />
                    <span className="relative h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  {variant === "admin" ? "All tenants" : "Live workspace"}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Navigation */}
        <div className={cn("flex-1 overflow-y-auto px-3 py-3", compact && "px-2")}>
          <Navigation
            role={role}
            collapsed={compact}
            onNavigate={isMobile ? onCloseMobile : undefined}
            variant={variant}
          />
        </div>

        {/* Footer */}
        <div className={cn("shrink-0 space-y-2 border-t border-white/[0.08] p-3", compact && "px-2")}>
          {!compact && variant === "restaurant" && restaurantSlug && (
            <Link
              href={`/delivery/${restaurantSlug}`}
              target="_blank"
              className="flex items-center justify-between rounded-lg px-3 py-2 text-[12px] font-medium text-white/60 transition-colors hover:bg-white/[0.05] hover:text-white"
            >
              Open online store
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
          {!compact && isPinMode && (
            <p className="rounded-lg bg-amber-400/10 px-3 py-2 text-[11px] leading-snug text-amber-200">
              Quick PIN sign-in is on. Set AUTH_MODE=traditional for full accounts.
            </p>
          )}
          {!isMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar  [" : "Collapse sidebar  ["}
              className={cn(
                "flex h-9 w-full items-center gap-3 rounded-lg px-3 text-[13px] font-medium text-white/50 transition-colors hover:bg-white/[0.05] hover:text-white",
                compact && "justify-center px-0"
              )}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-[18px] w-[18px]" />
              ) : (
                <>
                  <PanelLeftClose className="h-[18px] w-[18px]" />
                  Collapse
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={cn(
          "hidden shrink-0 transition-[width] duration-200 ease-out lg:block",
          collapsed ? "w-[72px]" : "w-64"
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[2px] animate-fade-in"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl animate-slide-in-left"
            aria-label="Navigation drawer"
          >
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
