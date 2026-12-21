"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import type { UserRole } from "@prisma/client";
import {
  ChefHat,
  ClipboardList,
  Clock,
  HelpCircle,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  Truck,
  User as UserIcon,
} from "lucide-react";
import { Dropdown, type DropdownItem } from "@/components/ui/Dropdown";
import { GlobalHeaderSearch } from "@/components/layout/GlobalHeaderSearch";
import { NotificationBell } from "@/components/layout/NotificationBell";
import {
  getVisibleNavItems,
  isNavItemActive,
  NAV_SECTION_LABELS,
} from "@/components/layout/Navigation";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

interface HeaderProps {
  title?: string;
  subtitle?: string;
  userName: string;
  userEmail: string;
  role: UserRole;
  restaurantName: string | null;
  onOpenMobileSidebar: () => void;
  variant?: "restaurant" | "admin";
}

const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: "Super admin",
  OWNER: "Owner",
  MANAGER: "Manager",
  WAITER: "Waiter",
  KITCHEN: "Kitchen",
  CASHIER: "Cashier",
};

const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 shadow-xs transition-colors hover:border-zinc-300 hover:text-zinc-900";

function formatShiftDuration(clockInAt: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(clockInAt).getTime()) / 60000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function Header({
  title = "Dashboard",
  userName,
  userEmail,
  role,
  onOpenMobileSidebar,
  variant = "restaurant",
}: HeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const { resolvedTheme, toggleTheme } = useTheme();
  const isGuestMode = userEmail === "guest@tableos.local";
  const [activeShiftInAt, setActiveShiftInAt] = useState<string | null>(null);
  const [shiftBusy, setShiftBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const currentPage = getVisibleNavItems(role, variant).find((item) =>
    isNavItemActive(pathname, item.href)
  );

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

  useEffect(() => {
    if (!activeShiftInAt) return;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [activeShiftInAt]);

  const handleShiftToggle = async () => {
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
          title: "Shift not updated",
          description: data?.error?.message ?? "Try again in a moment.",
        });
        return;
      }
      setActiveShiftInAt(action === "CLOCK_IN" ? data.shift?.clockInAt ?? null : null);
      setNow(Date.now());
      window.dispatchEvent(new CustomEvent("tableos-shift-updated"));
      toast({
        variant: "success",
        title: action === "CLOCK_IN" ? "Clocked in" : "Clocked out",
      });
    } finally {
      setShiftBusy(false);
    }
  };

  const quickActions: DropdownItem[] = [
    {
      id: "go-orders",
      label: "Live orders",
      icon: <ClipboardList className="h-4 w-4 text-zinc-500" />,
      onClick: () => router.push("/dashboard/orders"),
    },
    {
      id: "go-kitchen",
      label: "Kitchen display",
      icon: <ChefHat className="h-4 w-4 text-zinc-500" />,
      onClick: () => router.push("/dashboard/kitchen"),
    },
    {
      id: "go-delivery",
      label: "Delivery dispatch",
      icon: <Truck className="h-4 w-4 text-zinc-500" />,
      onClick: () => router.push("/dashboard/delivery"),
    },
    {
      id: "go-help",
      label: "Help center",
      icon: <HelpCircle className="h-4 w-4 text-zinc-500" />,
      onClick: () => router.push("/dashboard/faq"),
      separatorBefore: true,
    },
    ...(role === "OWNER" || role === "MANAGER"
      ? [
          {
            id: "go-settings",
            label: "Workspace settings",
            icon: <Settings className="h-4 w-4 text-zinc-500" />,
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

  const accountItems: DropdownItem[] = [
    ...(!isGuestMode
      ? [
          {
            id: "shift",
            label: activeShiftInAt ? "Clock out" : "Clock in",
            hint: activeShiftInAt ? formatShiftDuration(activeShiftInAt, now) : undefined,
            icon: <Clock className="h-4 w-4 text-zinc-500" />,
            disabled: shiftBusy,
            onClick: () => void handleShiftToggle(),
          },
        ]
      : []),
    {
      id: "theme",
      label: resolvedTheme === "dark" ? "Light mode" : "Dark mode",
      icon:
        resolvedTheme === "dark" ? (
          <Sun className="h-4 w-4 text-zinc-500" />
        ) : (
          <Moon className="h-4 w-4 text-zinc-500" />
        ),
      onClick: toggleTheme,
    },
    isGuestMode
      ? {
          id: "staff-login",
          label: "Staff sign in",
          icon: <LogIn className="h-4 w-4" />,
          onClick: () => router.push("/login"),
          separatorBefore: true,
        }
      : {
          id: "sign-out",
          label: "Sign out",
          icon: <LogOut className="h-4 w-4" />,
          danger: true,
          separatorBefore: true,
          onClick: () => void signOut({ callbackUrl: "/login" }),
        },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-[color-mix(in_oklab,var(--canvas)_86%,transparent)] backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation"
          className={cn(iconButton, "lg:hidden")}
        >
          <Menu className="h-[18px] w-[18px]" />
        </button>

        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
            <li className="hidden shrink-0 text-zinc-500 sm:block">
              {currentPage ? NAV_SECTION_LABELS[currentPage.section] : title}
            </li>
            <li className="hidden text-zinc-300 sm:block" aria-hidden="true">
              /
            </li>
            <li className="truncate font-semibold text-zinc-900" aria-current="page">
              {currentPage?.label ?? title}
            </li>
          </ol>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <GlobalHeaderSearch role={role} variant={variant} />

          {activeShiftInAt && (
            <span
              className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 xl:inline-flex"
              title="You are clocked in"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              On shift · {formatShiftDuration(activeShiftInAt, now)}
            </span>
          )}

          {variant === "restaurant" && (
            <Dropdown
              align="right"
              trigger={
                <span className={iconButton} title="Quick actions" aria-label="Quick actions">
                  <Plus className="h-[18px] w-[18px]" />
                </span>
              }
              items={quickActions}
            />
          )}

          {variant === "restaurant" && <NotificationBell />}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className={cn(iconButton, "hidden md:inline-flex")}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          <Dropdown
            align="right"
            header={
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-900">{userName}</p>
                <p className="truncate text-xs text-zinc-500">{userEmail}</p>
                <p className="mt-1.5 inline-flex rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600">
                  {isGuestMode ? `Guest · ${ROLE_LABELS[role]}` : ROLE_LABELS[role]}
                </p>
              </div>
            }
            trigger={
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-xs font-semibold text-white shadow-xs"
                aria-label="Account menu"
              >
                {initials || <UserIcon className="h-4 w-4" />}
              </span>
            }
            items={accountItems}
          />
        </div>
      </div>
    </header>
  );
}
