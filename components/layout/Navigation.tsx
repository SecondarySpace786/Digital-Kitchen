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
  Bike,
  Briefcase,
  ConciergeBell,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { canVisit, type AccessSubject } from "@/lib/access";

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
  /** Listed only in this role's menu. */
  home?: UserRole;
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
    label: "Manager Hub",
    href: "/dashboard/manager",
    section: "service",
    keywords: "operations manager dashboard",
    icon: Briefcase,
    home: "MANAGER",
  },
  {
    label: "Waiter Hub",
    href: "/dashboard/waiter",
    section: "service",
    keywords: "tables calls serve waiter",
    icon: ConciergeBell,
    home: "WAITER",
  },
  {
    label: "Cashier Counter",
    href: "/dashboard/cashier",
    section: "service",
    keywords: "billing cashier shift counter",
    icon: CreditCard,
    home: "CASHIER",
  },
  {
    label: "Rider Console",
    href: "/dashboard/rider",
    section: "service",
    keywords: "delivery rider assigned",
    icon: Bike,
    home: "RIDER",
  },
  {
    label: "Reception Desk",
    href: "/dashboard/reception",
    section: "service",
    keywords: "receptionist check-in waitlist",
    icon: CalendarCheck,
    home: "RECEPTIONIST",
  },
  {
    label: "Cleaning Queue",
    href: "/dashboard/cleaning",
    section: "service",
    keywords: "cleaning staff tables",
    icon: Sparkles,
    home: "CLEANING",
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
  },
  {
    label: "Delivery",
    href: "/dashboard/delivery",
    section: "service",
    keywords: "riders dispatch",
    icon: Truck,
  },
  {
    label: "Payments",
    href: "/dashboard/payments",
    section: "service",
    keywords: "receipts bills cash",
    icon: CreditCard,
  },
  {
    label: "Bookings & Waitlist",
    href: "/dashboard/bookings",
    section: "guests",
    keywords: "reservations queue",
    icon: CalendarCheck,
  },
  {
    label: "Customers",
    href: "/dashboard/customers",
    section: "guests",
    keywords: "crm loyalty guests",
    icon: UserCheck,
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
  },
  {
    label: "Tables & QR",
    href: "/dashboard/tables",
    section: "restaurant",
    keywords: "qr codes print",
    icon: QrCode,
  },
  {
    label: "Team & Roles",
    href: "/dashboard/staff",
    section: "restaurant",
    keywords: "shifts permissions",
    icon: Users,
  },
  {
    label: "Settings",
    href: "/dashboard/settings",
    section: "restaurant",
    keywords: "theme appearance tax wifi",
    icon: Settings,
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
  },
  {
    label: "Restaurants",
    href: "/admin#tenants",
    section: "platform",
    icon: Building2,
  },
];

export function getVisibleNavItems(
  viewer: AccessSubject,
  variant: "restaurant" | "admin" = "restaurant"
) {
  if (variant === "admin") return ADMIN_NAV_ITEMS;
  return RESTAURANT_NAV_ITEMS.filter(
    (item) => (!item.home || item.home === viewer.role) && canVisit(viewer, item.href)
  );
}

export function isNavItemActive(pathname: string, href: string) {
  const cleanHref = href.split("#")[0];
  return cleanHref === "/dashboard" || cleanHref === "/admin"
    ? pathname === cleanHref
    : pathname.startsWith(cleanHref);
}

interface NavigationProps {
  viewer: AccessSubject;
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
  viewer,
  collapsed = false,
  onNavigate,
  variant = "restaurant",
}: NavigationProps) {
  const pathname = usePathname();
  const groups = groupBySection(getVisibleNavItems(viewer, variant));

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
