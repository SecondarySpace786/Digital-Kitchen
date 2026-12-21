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

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  badge?: string;
  section: NavSection;
  /** Words that help the command palette find this page. */
  keywords?: string;
}

export const NAV_SECTION_LABELS: Record<NavSection, string> = {
  service: "Service",
  guests: "Guests",
  restaurant: "Restaurant",
  help: "Help",
  platform: "Platform",
};

export const RESTAURANT_NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, section: "service", keywords: "home dashboard kpi" },
  { label: "Live Floor Map", href: "/dashboard/floor-map", icon: Map, section: "service", keywords: "tables layout occupancy" },
  { label: "Orders", href: "/dashboard/orders", icon: ClipboardList, section: "service", keywords: "tickets queue approve" },
  {
    label: "Kitchen Display",
    href: "/dashboard/kitchen",
    icon: ChefHat,
    roles: ["OWNER", "MANAGER", "KITCHEN"],
    section: "service",
    keywords: "kds stations prep",
  },
  {
    label: "Delivery",
    href: "/dashboard/delivery",
    icon: Truck,
    roles: ["OWNER", "MANAGER", "WAITER", "CASHIER"],
    section: "service",
    keywords: "riders dispatch",
  },
  {
    label: "Payments",
    href: "/dashboard/payments",
    icon: CreditCard,
    roles: ["OWNER", "MANAGER", "CASHIER"],
    section: "service",
    keywords: "receipts bills cash",
  },
  {
    label: "Bookings & Waitlist",
    href: "/dashboard/bookings",
    icon: CalendarCheck,
    roles: ["OWNER", "MANAGER", "WAITER"],
    section: "guests",
    keywords: "reservations queue",
  },
  {
    label: "Customers",
    href: "/dashboard/customers",
    icon: UserCheck,
    roles: ["OWNER", "MANAGER", "CASHIER", "WAITER"],
    section: "guests",
    keywords: "crm loyalty points",
  },
  { label: "Guest Reviews", href: "/dashboard/reviews", icon: MessageSquareHeart, section: "guests", keywords: "ratings feedback" },
  {
    label: "Menu & Combos",
    href: "/dashboard/menu",
    icon: UtensilsCrossed,
    roles: ["OWNER", "MANAGER"],
    section: "restaurant",
    keywords: "dishes items categories",
  },
  {
    label: "Tables & QR",
    href: "/dashboard/tables",
    icon: QrCode,
    roles: ["OWNER", "MANAGER", "WAITER"],
    section: "restaurant",
    keywords: "qr codes print",
  },
  {
    label: "Team & Roles",
    href: "/dashboard/staff",
    icon: Users,
    roles: ["OWNER", "MANAGER"],
    section: "restaurant",
    keywords: "staff shifts permissions",
  },
  {
    label: "Settings",
    href: "/dashboard/settings",
    icon: Settings,
    roles: ["OWNER", "MANAGER"],
    section: "restaurant",
    keywords: "theme appearance tax whatsapp",
  },
  { label: "FAQ & Help", href: "/dashboard/faq", icon: HelpCircle, section: "help", keywords: "support questions" },
  { label: "About TableOS", href: "/dashboard/about", icon: Info, section: "help", keywords: "guide" },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: "Platform Overview", href: "/admin", icon: ShieldCheck, roles: ["SUPER_ADMIN"], section: "platform" },
  { label: "Restaurants", href: "/admin#tenants", icon: Building2, roles: ["SUPER_ADMIN"], section: "platform" },
];

export function getVisibleNavItems(role: UserRole, variant: "restaurant" | "admin" = "restaurant") {
  const source = variant === "admin" ? ADMIN_NAV_ITEMS : RESTAURANT_NAV_ITEMS;
  return source.filter((item) => !item.roles || item.roles.includes(role));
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

/** Sidebar navigation, grouped by job. Styled for the dark ink rail. */
export function Navigation({
  role,
  collapsed = false,
  onNavigate,
  variant = "restaurant",
}: NavigationProps) {
  const pathname = usePathname();
  const visibleItems = getVisibleNavItems(role, variant);
  const sections = Array.from(new Set(visibleItems.map((item) => item.section)));

  return (
    <nav aria-label="Primary navigation" className="space-y-5">
      {sections.map((section) => (
        <div key={section}>
          {collapsed ? (
            <div className="mx-auto mb-2 h-px w-6 bg-white/10" aria-hidden="true" />
          ) : (
            <p className="mb-1.5 px-3 text-[11px] font-medium text-white/40">
              {NAV_SECTION_LABELS[section]}
            </p>
          )}
          <ul className="space-y-0.5">
            {visibleItems
              .filter((item) => item.section === section)
              .map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors duration-150",
                        active
                          ? "bg-white/[0.09] text-white"
                          : "text-white/60 hover:bg-white/[0.05] hover:text-white",
                        collapsed && "justify-center px-0"
                      )}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 -left-3 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-amber-400"
                        />
                      )}
                      <Icon
                        className={cn(
                          "h-[18px] w-[18px] shrink-0 transition-colors",
                          active ? "text-amber-400" : "text-white/45 group-hover:text-white/80"
                        )}
                      />
                      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                      {!collapsed && item.badge && (
                        <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
