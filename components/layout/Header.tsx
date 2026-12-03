"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import type { UserRole } from "@prisma/client";
import {
  Menu,
  LogIn,
  LogOut,
  User as UserIcon,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Dropdown } from "@/components/ui/Dropdown";
import { NotificationBell } from "@/components/layout/NotificationBell";

interface HeaderProps {
  title?: string;
  subtitle?: string;
  userName: string;
  userEmail: string;
  role: UserRole;
  restaurantName: string | null;
  onOpenMobileSidebar: () => void;
}

export function Header({
  title = "Dashboard",
  subtitle,
  userName,
  userEmail,
  role,
  restaurantName,
  onOpenMobileSidebar,
}: HeaderProps) {
  const router = useRouter();
  const isGuestMode = userEmail === "guest@tableos.local";
  const initials = userName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-zinc-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 cursor-pointer lg:hidden"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="truncate text-base font-bold tracking-tight text-zinc-900 sm:text-lg">
              {title}
            </h1>
            {restaurantName && (
              <Badge variant="warning" className="hidden sm:inline-flex">
                <Sparkles className="h-3 w-3" />
                {restaurantName}
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="hidden truncate text-xs text-zinc-500 sm:block">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <NotificationBell />
        <Badge variant="neutral" className="hidden md:inline-flex font-mono">
          {role}
        </Badge>

        <Dropdown
          align="right"
          trigger={
            <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 hover:bg-zinc-50 transition-colors">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-amber-400">
                {initials || <UserIcon className="h-3.5 w-3.5" />}
              </div>
              <div className="hidden text-left sm:block">
                <p className="max-w-32 truncate text-xs font-semibold text-zinc-900">
                  {userName}
                </p>
                <p className="max-w-32 truncate text-[11px] text-zinc-500">
                  {userEmail}
                </p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            </div>
          }
          items={[
            {
              id: "role-info",
              label: isGuestMode ? `Guest Mode (${role})` : `Role: ${role}`,
              icon: <UserIcon className="h-4 w-4 text-zinc-400" />,
              onClick: () => {},
              disabled: true,
            },
            isGuestMode
              ? {
                  id: "staff-login",
                  label: "Staff Login",
                  icon: <LogIn className="h-4 w-4" />,
                  onClick: () => {
                    router.push("/login");
                  },
                }
              : {
                  id: "sign-out",
                  label: "Logout",
                  icon: <LogOut className="h-4 w-4" />,
                  danger: true,
                  onClick: () => {
                    void signOut({ callbackUrl: "/login" });
                  },
                },
          ]}
        />

        {isGuestMode ? (
          <button
            type="button"
            onClick={() => router.push("/login")}
            aria-label="Staff Login"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Staff Login</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              void signOut({ callbackUrl: "/login" });
            }}
            aria-label="Logout"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        )}
      </div>
    </header>
  );
}
