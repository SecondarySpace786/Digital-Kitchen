"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { UserRole } from "@prisma/client";
import {
  LayoutDashboard,
  Map,
  ClipboardList,
  UtensilsCrossed,
  QrCode,
  ChefHat,
  CreditCard,
  CalendarCheck,
  HelpCircle,
  Info,
  MessageSquareHeart,
  Truck,
  UserCheck,
  Users,
  Settings,
  ShieldCheck,
  Building2,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  badge?: string;
}

export const RESTAURANT_NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Live Floor Map",
    href: "/dashboard/floor-map",
    icon: Map,
    // badge: "M4",
  },
  {
    label: "Orders",
    href: "/dashboard/orders",
    icon: ClipboardList,
    // badge: "M3",
  },
  {
    label: "Delivery",
    href: "/dashboard/delivery",
    icon: Truck,
    roles: ["OWNER", "MANAGER", "WAITER", "CASHIER"],
  },
  {
    label: "Tables & QR",
    href: "/dashboard/tables",
    icon: QrCode,
    roles: ["OWNER", "MANAGER", "WAITER"],
  },
  {
    label: "Menu & Combos",
    href: "/dashboard/menu",
    icon: UtensilsCrossed,
    roles: ["OWNER", "MANAGER"],
  },
  {
    label: "Kitchen Display",
    href: "/dashboard/kitchen",
    icon: ChefHat,
    roles: ["OWNER", "MANAGER", "KITCHEN"],
  },
  {
    label: "Payments",
    href: "/dashboard/payments",
    icon: CreditCard,
    roles: ["OWNER", "MANAGER", "CASHIER"],
    // badge: "M5",
  },
  {
    label: "Customers",
    href: "/dashboard/customers",
    icon: UserCheck,
    roles: ["OWNER", "MANAGER", "CASHIER", "WAITER"],
  },
  {
    label: "Bookings & Waitlist",
    href: "/dashboard/bookings",
    icon: CalendarCheck,
    roles: ["OWNER", "MANAGER", "WAITER"],
  },
  {
    label: "Guest Reviews",
    href: "/dashboard/reviews",
    icon: MessageSquareHeart,
  },
  {
    label: "Team & Roles",
    href: "/dashboard/staff",
    icon: Users,
    roles: ["OWNER", "MANAGER"],
  },
  {
    label: "Settings",
    href: "/dashboard/settings",
    icon: Settings,
    roles: ["OWNER", "MANAGER"],
  },
  {
    label: "FAQ & Help",
    href: "/dashboard/faq",
    icon: HelpCircle,
  },
  {
    label: "About TableOS",
    href: "/dashboard/about",
    icon: Info,
  },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    label: "Platform Overview",
    href: "/admin",
    icon: ShieldCheck,
    roles: ["SUPER_ADMIN"],
  },
  {
    label: "Restaurants",
    href: "/admin#tenants",
    icon: Building2,
    roles: ["SUPER_ADMIN"],
  },
];

interface NavigationProps {
  role: UserRole;
  collapsed?: boolean;
  onNavigate?: () => void;
  variant?: "restaurant" | "admin";
}

export function Navigation({
  role,
  collapsed = false,
  onNavigate,
  variant = "restaurant",
}: NavigationProps) {
  const pathname = usePathname();
  const sourceItems =
    variant === "admin" ? ADMIN_NAV_ITEMS : RESTAURANT_NAV_ITEMS;

  const visibleItems = sourceItems.filter(
    (item) => !item.roles || item.roles.includes(role)
  );

  return (
    <nav aria-label="Primary navigation" className="space-y-1">
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const cleanHref = item.href.split("#")[0];
        const isActive =
          cleanHref === "/dashboard" || cleanHref === "/admin"
            ? pathname === cleanHref
            : pathname.startsWith(cleanHref);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
              isActive
                ? "bg-zinc-900 text-white shadow-xs"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
              collapsed && "justify-center px-2"
            )}
          >
            <Icon
              className={cn(
                "h-4.5 w-4.5 shrink-0 transition-colors",
                isActive
                  ? "text-amber-400"
                  : "text-zinc-500 group-hover:text-zinc-900"
              )}
            />
            {!collapsed && (
              <>
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge && (
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                      isActive
                        ? "bg-white/15 text-amber-300"
                        : "bg-zinc-100 text-zinc-500"
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
