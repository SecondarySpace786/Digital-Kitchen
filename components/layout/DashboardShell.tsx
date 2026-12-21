"use client";

import React, { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { DashboardFooter } from "@/components/layout/DashboardFooter";
import { DashboardAiAssistant } from "@/components/layout/DashboardAiAssistant";
import { MobileTabBar } from "@/components/layout/MobileTabBar";

interface DashboardShellProps {
  children: React.ReactNode;
  userName: string;
  userEmail: string;
  role: UserRole;
  restaurantName: string | null;
  restaurantSlug: string | null;
  variant?: "restaurant" | "admin";
  title?: string;
  subtitle?: string;
  isPinMode?: boolean;
}

const COLLAPSE_KEY = "tableos_sidebar_collapsed";
const COLLAPSE_EVENT = "tableos-sidebar-change";

function subscribeCollapse(callback: () => void) {
  window.addEventListener(COLLAPSE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return Boolean(
    el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
  );
}

export function DashboardShell({
  children,
  userName,
  userEmail,
  role,
  restaurantName,
  restaurantSlug,
  variant = "restaurant",
  title,
  subtitle,
  isPinMode = false,
}: DashboardShellProps) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeCollapse, readCollapsed, () => false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleCollapsed = useCallback(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, readCollapsed() ? "0" : "1");
    } catch {
      // Storage can be unavailable in private browsing.
    }
    window.dispatchEvent(new Event(COLLAPSE_EVENT));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "[" && !event.metaKey && !event.ctrlKey && !isTypingTarget(event.target)) {
        toggleCollapsed();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleCollapsed]);

  return (
    <div className="flex min-h-screen bg-canvas text-zinc-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-lg focus:bg-zinc-900 focus:px-3 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>

      <Sidebar
        restaurantName={restaurantName}
        restaurantSlug={restaurantSlug}
        role={role}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        variant={variant}
        isPinMode={isPinMode}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={title}
          subtitle={subtitle}
          userName={userName}
          userEmail={userEmail}
          role={role}
          restaurantName={restaurantName}
          onOpenMobileSidebar={() => setMobileOpen(true)}
          variant={variant}
        />
        <main
          id="main-content"
          key={pathname}
          className="mx-auto w-full max-w-[1600px] flex-1 animate-rise-in px-4 pt-6 pb-10 sm:px-6 lg:px-8 lg:pb-12"
        >
          {children}
        </main>
        {variant === "restaurant" && (
          <DashboardFooter restaurantName={restaurantName} restaurantSlug={restaurantSlug} />
        )}
      </div>

      {variant === "restaurant" && (
        <>
          <MobileTabBar role={role} onOpenMore={() => setMobileOpen(true)} />
          <DashboardAiAssistant restaurantName={restaurantName} />
        </>
      )}
    </div>
  );
}
