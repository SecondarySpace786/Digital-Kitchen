"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import type { UserRole } from "@prisma/client";
import {
  ChefHat,
  ChevronDown,
  ClipboardList,
  Clock,
  HelpCircle,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Truck,
  User as UserIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Dropdown, type DropdownItem } from "@/components/ui/Dropdown";
import { GlobalHeaderSearch } from "@/components/layout/GlobalHeaderSearch";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useToast } from "@/components/ui/ToastProvider";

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
  const { toast } = useToast();
  const { resolvedTheme, toggleTheme } = useTheme();
  const isGuestMode = userEmail === "guest@tableos.local";
  const [activeShiftInAt, setActiveShiftInAt] = useState<string | null>(null);
  const [shiftBusy, setShiftBusy] = useState(false);

  useEffect(() => {
    if (isGuestMode) return;
    let active = true;
    const loadShift = () => {
      fetch("/api/staff/shifts", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && data) {
            setActiveShiftInAt(data.activeShift?.clockInAt ?? null);
          }
        })
        .catch(() => {});
    };
    loadShift();
    window.addEventListener("tableos-shift-updated", loadShift);
    return () => {
      active = false;
      window.removeEventListener("tableos-shift-updated", loadShift);
    };
  }, [isGuestMode]);

  const handleShiftToggleFromMenu = async () => {
    if (shiftBusy || isGuestMode) return;
    setShiftBusy(true);
    const action = activeShiftInAt ? "CLOCK_OUT" : "CLOCK_IN";
    try {
      const res = await fetch("/api/staff/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Shift update failed",
          description: data?.error?.message ?? "Could not update shift.",
        });
        return;
      }
      setActiveShiftInAt(
        action === "CLOCK_IN" ? data.shift?.clockInAt ?? null : null
      );
      window.dispatchEvent(new CustomEvent("tableos-shift-updated"));
      toast({
        variant: "success",
        title: action === "CLOCK_IN" ? "Clocked In" : "Clocked Out",
      });
    } finally {
      setShiftBusy(false);
    }
  };

  const quickToolItems: DropdownItem[] = [
    ...(!isGuestMode
      ? [
          {
            id: "tool-shift",
            label: activeShiftInAt ? "Clock Out (On Shift)" : "Clock In (Start Shift)",
            icon: <Clock className="h-4 w-4 text-emerald-600" />,
            disabled: shiftBusy,
            onClick: () => {
              void handleShiftToggleFromMenu();
            },
          },
        ]
      : []),
    {
      id: "tool-theme",
      label:
        resolvedTheme === "dark"
          ? "Switch to Light Mode"
          : "Switch to Dark Mode",
      icon:
        resolvedTheme === "dark" ? (
          <Sun className="h-4 w-4 text-amber-500" />
        ) : (
          <Moon className="h-4 w-4 text-zinc-700" />
        ),
      onClick: toggleTheme,
    },
    {
      id: "tool-orders",
      label: "Live Orders",
      icon: <ClipboardList className="h-4 w-4 text-amber-600" />,
      onClick: () => router.push("/dashboard/orders"),
    },
    {
      id: "tool-kitchen",
      label: "Kitchen Display",
      icon: <ChefHat className="h-4 w-4 text-amber-600" />,
      onClick: () => router.push("/dashboard/kitchen"),
    },
    {
      id: "tool-delivery",
      label: "Delivery Dispatch",
      icon: <Truck className="h-4 w-4 text-amber-600" />,
      onClick: () => router.push("/dashboard/delivery"),
    },
    {
      id: "tool-faq",
      label: "FAQ & Help Center",
      icon: <HelpCircle className="h-4 w-4 text-amber-600" />,
      onClick: () => router.push("/dashboard/faq"),
    },
    ...(role === "OWNER" || role === "MANAGER"
      ? [
          {
            id: "tool-settings",
            label: "Workspace Settings",
            icon: <Settings className="h-4 w-4 text-zinc-600" />,
            onClick: () => router.push("/dashboard/settings"),
          },
        ]
      : []),
  ];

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
            <h1 className="truncate text-sm font-bold tracking-tight text-zinc-900 sm:text-base">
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

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <Badge variant="neutral" className="hidden md:inline-flex font-mono">
          {role}
        </Badge>

        <GlobalHeaderSearch />

        <Dropdown
          align="right"
          trigger={
            <div
              title="Quick Tools"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-600" />
              <span className="hidden sm:inline">Tools</span>
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            </div>
          }
          items={quickToolItems}
        />

        <NotificationBell />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            resolvedTheme === "dark"
              ? "Switch to light mode"
              : "Switch to dark mode"
          }
          title={
            resolvedTheme === "dark"
              ? "Switch to light mode"
              : "Switch to dark mode"
          }
          className="hidden md:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-zinc-700" />
          )}
        </button>

        <Dropdown
          align="right"
          trigger={
            <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-2 sm:px-2.5 py-1.5 hover:bg-zinc-50 transition-colors">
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
      </div>
    </header>
  );
}
