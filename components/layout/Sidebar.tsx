"use client";

import React from "react";
import Link from "next/link";
import type { UserRole } from "@prisma/client";
import {
  ChevronLeft,
  ChevronRight,
  Store,
  X,
  Utensils,
} from "lucide-react";
import { Navigation } from "@/components/layout/Navigation";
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
}

export function Sidebar({
  restaurantName,
  restaurantSlug,
  role,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  variant = "restaurant",
}: SidebarProps) {
  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-white border-r border-zinc-200">
      {/* Brand header */}
      <div
        className={cn(
          "flex h-16 items-center justify-between border-b border-zinc-100 px-4",
          !isMobile && collapsed && "justify-center px-2"
        )}
      >
        <Link
          href={variant === "admin" ? "/admin" : "/dashboard"}
          className="flex items-center gap-2.5 min-w-0"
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

      {/* Tenant badge */}
      {(isMobile || !collapsed) && (
        <div className="mx-3 mt-4 rounded-xl border border-zinc-200/80 bg-[#f8f7f4] p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
              <Store className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-zinc-900">
                {variant === "admin"
                  ? "Super Admin Workspace"
                  : restaurantName ?? "My Restaurant"}
              </p>
              <p className="truncate font-mono text-[11px] text-zinc-500">
                {variant === "admin"
                  ? "Global SaaS Scope"
                  : restaurantSlug
                  ? `/r/${restaurantSlug}`
                  : "Tenant isolated"}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Navigation links */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <Navigation
          role={role}
          collapsed={!isMobile && collapsed}
          onNavigate={isMobile ? onCloseMobile : undefined}
          variant={variant}
        />
      </div>

      {/* Footer note */}
      {(isMobile || !collapsed) && (
        <div className="border-t border-zinc-100 p-4">
          <div className="rounded-xl bg-zinc-50 p-3 text-xs">
            <p className="font-semibold text-zinc-800">PIN Access Mode</p>
            <p className="mt-0.5 text-zinc-500">
              Temporary PIN login active. Set AUTH_MODE=traditional to restore full registration.
            </p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={cn(
          "hidden lg:block shrink-0 transition-all duration-200",
          collapsed ? "w-20" : "w-68"
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
