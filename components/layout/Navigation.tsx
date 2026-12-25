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

export type NavSection = "service" | "guests" | "restaurant" | "help" | "platform";

export const NAV_SECTION_LABELS: Record<NavSection, string> = {
  service: "Service",
  guests: "Guests",
  restaurant: "Restaurant",
  help: "Help",
  platform: "Platform",
};

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  badge?: string;
  section: NavSection;
  /** Extra words that help global search find the page. */
  keywords?: string;
}

export const RESTAURANT_NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/dashboard",
    section: "service",
    keywords: "home dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Live Floor Map",
    href: "/dashboard/floor-map",
    section: "service",
    keywords: "tables layout occupancy",
    icon: Map,
  },
  {
    label: "Orders",
    href: "/dashboard/orders",
    section: "service",
    keywords: "tickets queue approve",
    icon: ClipboardList,
  },
  {
    label: "Kitchen Display",
    href: "/dashboard/kitchen",
    section: "service",
    keywords: "kds stations prep",
    icon: ChefHat,
    roles: ["OWNER", "MANAGER", "KITCHEN"],
  },
  {
    label: "Delivery",
    href: "/dashboard/delivery",
    section: "service",
    keywords: "riders dispatch",
    icon: Truck,
    roles: ["OWNER", "MANAGER", "WAITER", "CASHIER"],
  },
  {
    label: "Payments",
    href: "/dashboard/payments",
    section: "service",
    keywords: "receipts bills cash",
    icon: CreditCard,
    roles: ["OWNER", "MANAGER", "CASHIER"],
  },
  {
    label: "Bookings & Waitlist",
    href: "/dashboard/bookings",
    section: "guests",
    keywords: "reservations queue",
    icon: CalendarCheck,
    roles: ["OWNER", "MANAGER", "WAITER"],
  },
  {
    label: "Customers",
    href: "/dashboard/customers",
    section: "guests",
    keywords: "crm loyalty guests",
    icon: UserCheck,
    roles: ["OWNER", "MANAGER", "CASHIER", "WAITER"],
  },
  {
    label: "Guest Reviews",
    href: "/dashboard/reviews",
    section: "guests",
    keywords: "ratings feedback",
    icon: MessageSquareHeart,
  },
  {
    label: "Menu & Combos",
    href: "/dashboard/menu",
    section: "restaurant",
    keywords: "dishes items categories",
    icon: UtensilsCrossed,
    roles: ["OWNER", "MANAGER"],
  },
  {
    label: "Tables & QR",
    href: "/dashboard/tables",
    section: "restaurant",
    keywords: "qr codes print",
    icon: QrCode,
    roles: ["OWNER", "MANAGER", "WAITER"],
  },
  {
    label: "Team & Roles",
    href: "/dashboard/staff",
    section: "restaurant",
    keywords: "shifts permissions",
    icon: Users,
    roles: ["OWNER", "MANAGER"],
  },
  {
    label: "Settings",
    href: "/dashboard/settings",
    section: "restaurant",
    keywords: "theme appearance tax wifi",
    icon: Settings,
    roles: ["OWNER", "MANAGER"],
  },
  {
    label: "FAQ & Help",
    href: "/dashboard/faq",
    section: "help",
    keywords: "support questions",
    icon: HelpCircle,
  },
  {
    label: "About TableOS",
    href: "/dashboard/about",
    section: "help",
    keywords: "guide",
    icon: Info,
  },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    label: "Platform Overview",
    href: "/admin",
    section: "platform",
    icon: ShieldCheck,
    roles: ["SUPER_ADMIN"],
  },
  {
    label: "Restaurants",
    href: "/admin#tenants",
    section: "platform",
    icon: Building2,
    roles: ["SUPER_ADMIN"],
  },
];

export function getVisibleNavItems(
  role: UserRole,
  variant: "restaurant" | "admin" = "restaurant"
) {
  const items = variant === "admin" ? ADMIN_NAV_ITEMS : RESTAURANT_NAV_ITEMS;
  return items.filter((item) => !item.roles || item.roles.includes(role));
}

export function isNavItemActive(pathname: string, href: string) {
  const cleanHref = href.split("#")[0];
  return cleanHref === "/dashboard" || cleanHref === "/admin"
    ? pathname === cleanHref
    : pathname.startsWith(cleanHref);
}

interface NavigationProps {
  role: UserRole;
  collapsed?: boolean;
  onNavigate?: () => void;
  variant?: "restaurant" | "admin";
}

function groupBySection(items: NavItem[]) {
  const sections = Array.from(new Set(items.map((item) => item.section)));
  return sections.map((section) => ({
    section,
    items: items.filter((item) => item.section === section),
  }));
}

function NavLink({
  item,
  isActive,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "group relative flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500",
        isActive
          ? "bg-zinc-900 text-white shadow-xs"
          : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:text-zinc-100",
        collapsed && "justify-center px-2"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-amber-500 transition-[opacity,scale] duration-200",
          collapsed ? "-left-2" : "-left-3",
          isActive ? "scale-y-100 opacity-100" : "scale-y-0 opacity-0"
        )}
      />
      <Icon
        className={cn(
          "h-4.5 w-4.5 shrink-0 transition-colors",
          isActive ? "text-amber-400" : "text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-100"
        )}
      />
      {!collapsed && (
        <>
          <span className="flex-1 truncate transition-opacity duration-200 starting:opacity-0">
            {item.label}
          </span>
          {item.badge && (
            <span
              className={cn(
                "rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                isActive ? "bg-white/15 text-amber-300" : "bg-zinc-100 text-zinc-500"
              )}
            >
              {item.badge}
            </span>
          )}
        </>
      )}
    </Link>
  );
}

export function Navigation({
  role,
  collapsed = false,
  onNavigate,
  variant = "restaurant",
}: NavigationProps) {
  const pathname = usePathname();
  const groups = groupBySection(getVisibleNavItems(role, variant));

  return (
    <nav aria-label="Primary navigation" className={collapsed ? "space-y-3" : "space-y-5"}>
      {groups.map(({ section, items }) => (
        <div key={section} role="group" aria-label={NAV_SECTION_LABELS[section]} className="space-y-1">
          {!collapsed && (
            <p className="truncate px-3 pb-1 text-[11px] font-semibold text-zinc-500 transition-opacity duration-200 starting:opacity-0">
              {NAV_SECTION_LABELS[section]}
            </p>
          )}
          {items.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              isActive={isNavItemActive(pathname, item.href)}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}
