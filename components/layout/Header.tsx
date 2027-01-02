"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChefHat,
  ClipboardList,
  Clock,
  HelpCircle,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Plus,
  Settings,
  Sun,
  Truck,
  User as UserIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Dropdown, type DropdownItem } from "@/components/ui/Dropdown";
import { GlobalHeaderSearch } from "@/components/layout/GlobalHeaderSearch";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { ShiftStatusBadge } from "@/components/layout/ShiftStatusBadge";
import { ConnectionIndicator } from "@/features/sync/ConnectionIndicator";
import { signOutHere, waitingHere } from "@/lib/offline/sign-out";
import { Breadcrumbs } from "@/components/navigation/Breadcrumbs";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { mayLeave } from "@/components/navigation/unsaved";
import { MotionSettingsPanel } from "@/components/motion/MotionSettingsPanel";
import { Modal } from "@/components/ui/Modal";
import { useStaffShift } from "@/components/layout/useStaffShift";
import { useTheme } from "@/components/providers/ThemeProvider";
import type { AccessSubject } from "@/lib/access";
import { ROLE_LABELS } from "@/lib/rbac";
import { cn } from "@/lib/utils";

interface HeaderProps {
  title?: string;
  userName: string;
  userEmail: string;
  viewer: AccessSubject;
  roleLabel?: string;
  variant?: "restaurant" | "admin";
  onOpenMobileSidebar: () => void;
}

const QUICK_ACTIONS = [
  { href: "/dashboard/orders", label: "Live Orders", icon: ClipboardList },
  { href: "/dashboard/kitchen", label: "Kitchen Display", icon: ChefHat },
  { href: "/dashboard/delivery", label: "Delivery Dispatch", icon: Truck },
  { href: "/dashboard/faq", label: "Help Center", icon: HelpCircle, separatorBefore: true },
  { href: "/dashboard/settings", label: "Workspace Settings", icon: Settings },
];

const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer";

export function Header({
  title = "Dashboard",
  userName,
  userEmail,
  viewer,
  roleLabel,
  variant = "restaurant",
  onOpenMobileSidebar,
}: HeaderProps) {
  const router = useRouter();
  const { resolvedTheme, toggleTheme } = useTheme();
  const isGuestMode = userEmail === "guest@tableos.local";
  const shift = useStaffShift(!isGuestMode);
  const [motionOpen, setMotionOpen] = useState(false);

  const { items: pages } = useNavigation();
  const ThemeIcon = resolvedTheme === "dark" ? Sun : Moon;
  const themeLabel = resolvedTheme === "dark" ? "Light Mode" : "Dark Mode";

  const quickActions: DropdownItem[] = QUICK_ACTIONS.filter((action) =>
    pages.some((page) => page.href === action.href)
  ).map(({ href, label, icon: Icon, separatorBefore }) => ({
    id: href,
    label,
    separatorBefore,
    icon: <Icon className="h-4 w-4 text-amber-600" />,
    onClick: () => mayLeave(href) && router.push(href),
  }));

  const accountItems: DropdownItem[] = [
    ...(isGuestMode
      ? []
      : [
          {
            id: "shift",
            label: shift.isClockedIn ? "Clock Out" : "Clock In",
            hint: shift.isClockedIn ? "On shift" : undefined,
            icon: <Clock className="h-4 w-4 text-emerald-600" />,
            disabled: shift.busy,
            onClick: () => void shift.toggle(),
          },
        ]),
    {
      id: "theme",
      label: themeLabel,
      icon: <ThemeIcon className="h-4 w-4 text-zinc-500" />,
      onClick: toggleTheme,
    },
    {
      id: "motion",
      label: "Appearance & Motion",
      icon: <Sparkles className="h-4 w-4 text-zinc-500" />,
      onClick: () => setMotionOpen(true),
    },
    isGuestMode
      ? {
          id: "staff-login",
          label: "Staff Login",
          icon: <LogIn className="h-4 w-4" />,
          separatorBefore: true,
          onClick: () => router.push("/login"),
        }
      : {
          id: "sign-out",
          label: "Sign Out",
          icon: <LogOut className="h-4 w-4" />,
          danger: true,
          separatorBefore: true,
          onClick: () => void signOut(),
        },
  ];

  const signOut = async () => {
    const waiting = await waitingHere();
    const question = `${waiting} ${waiting === 1 ? "sale on this device has" : "sales on this device have"} not reached the server. They stay saved here, and are sent when the same person or a supervisor signs in on this device. Sign out?`;
    if (!waiting || window.confirm(question)) await signOutHere();
  };

  const initials = userName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-zinc-200/80 bg-white/90 px-4 backdrop-blur-md min-[375px]:gap-3 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
          className={cn(iconButton, "shrink-0 lg:hidden")}
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <Breadcrumbs fallback={title} />

        <div className="flex shrink-0 items-center gap-1 min-[375px]:gap-1.5 sm:gap-2">
          <GlobalHeaderSearch />

          <ShiftStatusBadge clockInAt={shift.clockInAt} />

          {quickActions.length > 0 && (
            <Dropdown
              trigger={
                <span className={iconButton} title="Quick actions">
                  <Plus className="h-4 w-4" />
                  <span className="sr-only">Quick actions</span>
                </span>
              }
              items={quickActions}
            />
          )}

          {variant === "restaurant" && <ConnectionIndicator />}
          {variant === "restaurant" && <NotificationBell />}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${themeLabel}`}
            title={`Switch to ${themeLabel}`}
            className={cn(iconButton, "hidden md:inline-flex")}
          >
            <ThemeIcon key={resolvedTheme} className={cn("motion-spin-in h-4 w-4", resolvedTheme === "dark" && "text-amber-400")} />
          </button>

          <Dropdown
            trigger={
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-xs font-bold text-amber-400">
                {initials || <UserIcon className="h-4 w-4" />}
                <span className="sr-only">Account menu</span>
              </span>
            }
            header={
              <div className="max-w-56">
                <p className="truncate text-sm font-semibold text-zinc-900">{userName}</p>
                <p className="truncate text-xs text-zinc-500">{userEmail}</p>
                <Badge variant="neutral" className="mt-1.5 font-mono">
                  {isGuestMode ? `Guest · ${ROLE_LABELS[viewer.role]}` : roleLabel ?? ROLE_LABELS[viewer.role]}
                </Badge>
              </div>
            }
            items={accountItems}
          />
        </div>
      </header>
    <Modal open={motionOpen} onClose={() => setMotionOpen(false)} title="Appearance & Motion" size="lg">
        <MotionSettingsPanel />
      </Modal>
    </>
  );
}
