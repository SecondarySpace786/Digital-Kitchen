"use client";

import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { useCallback, useState } from "react";
import type { UserRole } from "@prisma/client";
import { Sidebar } from "@/components/layout/Sidebar";
import { useSidebarCollapsed } from "@/components/layout/useSidebarCollapsed";
import { Header } from "@/components/layout/Header";
import { DashboardFooter } from "@/components/layout/DashboardFooter";
import { DashboardAiAssistant } from "@/components/layout/DashboardAiAssistant";

interface DashboardShellProps {
  children: React.ReactNode;
  userName: string;
  userEmail: string;
  role: UserRole;
  restaurantName: string | null;
  restaurantSlug: string | null;
  variant?: "restaurant" | "admin";
  title?: string;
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
}: DashboardShellProps) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);

  return (
    <RealtimeProvider>
    <div className="flex min-h-screen bg-[#f8f7f4] text-zinc-900">
      <Sidebar
        restaurantName={restaurantName}
        restaurantSlug={restaurantSlug}
        role={role}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={closeMobile}
        variant={variant}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={title}
          userName={userName}
          userEmail={userEmail}
          role={role}
          variant={variant}
          onOpenMobileSidebar={() => setMobileOpen(true)}
        />
        <main className="flex-1 px-4 pt-6 pb-16 sm:px-6 lg:px-8">{children}</main>
        {variant === "restaurant" && (
          <DashboardFooter
            restaurantName={restaurantName}
            restaurantSlug={restaurantSlug}
          />
        )}
      </div>
      {variant === "restaurant" && (
        <DashboardAiAssistant restaurantName={restaurantName} />
      )}
    </div>
    </RealtimeProvider>
  );
}
