"use client";

import React, { useState } from "react";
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
  AlarmClock,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ChevronDown,
  ClipboardCheck,
  Cog,
  CookingPot,
  Factory,
  ListChecks,
  Package,
  Recycle,
  SlidersHorizontal,
  Warehouse,
  ChartColumn,
  HandCoins,
  Landmark,
  Receipt,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  findActiveNavHref,
  normalizeRoutePath,
} from "@/lib/nav-match";
import { useActiveIndicator } from "@/components/motion/useActiveIndicator";
import { canVisit, type AccessSubject } from "@/lib/access";

export type NavSection = "service" | "guests" | "workforce" | "marketing" | "finance" | "inventory" | "restaurant" | "help" | "platform";

export const NAV_SECTION_LABELS: Record<NavSection, string> = {
  service: "Service",
  guests: "Guests",
  workforce: "Workforce",
  marketing: "Marketing",
  finance: "Finance",
  inventory: "Inventory",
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
  /** Animation of the icon on the page loader; see app/motion.css. */
  loader?: string;
  section: NavSection;
  /** Extra words that help global search find the page. */
  keywords?: string;
}

export const RESTAURANT_NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/dashboard",
    loader: "sequence",
    section: "service",
    keywords: "home dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Manager Hub",
    href: "/dashboard/manager",
    loader: "breathe",
    section: "service",
    keywords: "operations manager dashboard",
    icon: Briefcase,
    home: "MANAGER",
  },
  {
    label: "Waiter Hub",
    href: "/dashboard/waiter",
    loader: "swing",
    section: "service",
    keywords: "tables calls serve waiter",
    icon: ConciergeBell,
    home: "WAITER",
  },
  {
    label: "Cashier Counter",
    href: "/dashboard/cashier",
    loader: "pulse",
    section: "service",
    keywords: "billing cashier shift counter",
    icon: CreditCard,
    home: "CASHIER",
  },
  {
    label: "Rider Console",
    href: "/dashboard/rider",
    loader: "drive",
    section: "service",
    keywords: "delivery rider assigned",
    icon: Bike,
    home: "RIDER",
  },
  {
    label: "Reception Desk",
    href: "/dashboard/reception",
    loader: "sequence",
    section: "service",
    keywords: "receptionist check-in waitlist",
    icon: CalendarCheck,
    home: "RECEPTIONIST",
  },
  {
    label: "Cleaning Queue",
    href: "/dashboard/cleaning",
    loader: "breathe",
    section: "service",
    keywords: "cleaning staff tables",
    icon: Sparkles,
    home: "CLEANING",
  },
  {
    label: "Live Floor Map",
    href: "/dashboard/floor-map",
    loader: "unfold",
    section: "service",
    keywords: "tables layout occupancy",
    icon: Map,
  },
  {
    label: "Point of Sale",
    href: "/dashboard/pos",
    loader: "pulse",
    section: "service",
    keywords: "pos billing counter checkout terminal",
    icon: ShoppingBag,
  },
  {
    label: "Orders",
    href: "/dashboard/orders",
    loader: "draw",
    section: "service",
    keywords: "tickets queue approve",
    icon: ClipboardList,
  },
  {
    label: "Kitchen Display",
    href: "/dashboard/kitchen",
    loader: "steam",
    section: "service",
    keywords: "kds stations prep",
    icon: ChefHat,
  },
  {
    label: "Delivery",
    href: "/dashboard/delivery",
    loader: "drive",
    section: "service",
    keywords: "riders dispatch",
    icon: Truck,
  },
  {
    label: "Payments",
    href: "/dashboard/payments",
    loader: "pulse",
    section: "service",
    keywords: "receipts bills cash",
    icon: CreditCard,
  },
  {
    label: "Bookings & Waitlist",
    href: "/dashboard/bookings",
    loader: "sequence",
    section: "guests",
    keywords: "reservations queue",
    icon: CalendarCheck,
  },
  {
    label: "Customers",
    href: "/dashboard/customers",
    loader: "sequence",
    section: "guests",
    keywords: "crm loyalty guests",
    icon: UserCheck,
  },
  {
    label: "Guest Reviews",
    href: "/dashboard/reviews",
    loader: "twinkle",
    section: "guests",
    keywords: "ratings feedback",
    icon: MessageSquareHeart,
  },
  {
    label: "Financial Overview",
    href: "/dashboard/finance",
    loader: "sequence",
    section: "finance",
    keywords: "finance money profit sales",
    icon: Wallet,
  },
  {
    label: "Expenses",
    href: "/dashboard/finance/expenses",
    loader: "sequence",
    section: "finance",
    keywords: "finance bills rent salary approvals",
    icon: Receipt,
  },
  {
    label: "Cash & Banking",
    href: "/dashboard/finance/accounts",
    loader: "sequence",
    section: "finance",
    keywords: "finance bank drawer transactions wallet",
    icon: Landmark,
  },
  {
    label: "Money Owed",
    href: "/dashboard/finance/payable",
    loader: "sequence",
    section: "finance",
    keywords: "finance receivable payable outstanding",
    icon: HandCoins,
  },
  {
    label: "Profit & Reports",
    href: "/dashboard/finance/profit-loss",
    loader: "sequence",
    section: "finance",
    keywords: "finance ledger balance sheet budgets menu profitability",
    icon: ChartColumn,
  },
  {
    label: "Financial Settings",
    href: "/dashboard/finance/settings",
    loader: "sequence",
    section: "finance",
    keywords: "finance activate lock period",
    icon: SlidersHorizontal,
  },
  {
    label: "Inventory Overview",
    href: "/dashboard/inventory",
    loader: "pulse",
    section: "inventory",
    keywords: "stock inventory",
    icon: Package,
  },
  {
    label: "Ingredients",
    href: "/dashboard/inventory/ingredients",
    loader: "sequence",
    section: "inventory",
    keywords: "stock inventory",
    icon: Boxes,
  },
  {
    label: "Categories & Storage",
    href: "/dashboard/inventory/categories",
    loader: "unfold",
    section: "inventory",
    keywords: "stock inventory",
    icon: Warehouse,
  },
  {
    label: "Recipes & Costing",
    href: "/dashboard/inventory/recipes",
    loader: "steam",
    section: "inventory",
    keywords: "stock inventory",
    icon: CookingPot,
  },
  {
    label: "Stock Movements",
    href: "/dashboard/inventory/movements",
    loader: "swing",
    section: "inventory",
    keywords: "stock inventory",
    icon: ArrowLeftRight,
  },
  {
    label: "Suppliers",
    href: "/dashboard/inventory/suppliers",
    loader: "drive",
    section: "inventory",
    keywords: "stock inventory",
    icon: Factory,
  },
  {
    label: "Purchase Orders",
    href: "/dashboard/inventory/purchases",
    loader: "draw",
    section: "inventory",
    keywords: "stock inventory",
    icon: ClipboardCheck,
  },
  {
    label: "Stock Adjustments",
    href: "/dashboard/inventory/adjustments",
    loader: "sequence",
    section: "inventory",
    keywords: "stock inventory",
    icon: SlidersHorizontal,
  },
  {
    label: "Expiry Management",
    href: "/dashboard/inventory/expiry",
    loader: "rewind",
    section: "inventory",
    keywords: "stock inventory",
    icon: AlarmClock,
  },
  {
    label: "Food Wastage",
    href: "/dashboard/inventory/wastage",
    loader: "spin",
    section: "inventory",
    keywords: "stock inventory",
    icon: Recycle,
  },
  {
    label: "Stocktaking",
    href: "/dashboard/inventory/stocktaking",
    loader: "draw",
    section: "inventory",
    keywords: "stock inventory",
    icon: ListChecks,
  },
  {
    label: "Inventory Reports",
    href: "/dashboard/inventory/reports",
    loader: "unfold",
    section: "inventory",
    keywords: "stock inventory",
    icon: BarChart3,
  },
  {
    label: "Inventory Settings",
    href: "/dashboard/inventory/settings",
    loader: "spin",
    section: "inventory",
    keywords: "stock inventory",
    icon: Cog,
  },
  {
    label: "Menu & Combos",
    href: "/dashboard/menu",
    loader: "draw",
    section: "restaurant",
    keywords: "dishes items categories",
    icon: UtensilsCrossed,
  },
  {
    label: "Tables & QR",
    href: "/dashboard/tables",
    loader: "scan",
    section: "restaurant",
    keywords: "qr codes print",
    icon: QrCode,
  },
  {
    label: "Team & Roles",
    href: "/dashboard/staff",
    loader: "sequence",
    section: "restaurant",
    keywords: "shifts permissions",
    icon: Users,
  },
  {
    label: "Workforce Overview",
    href: "/dashboard/workforce",
    loader: "sequence",
    section: "workforce",
    keywords: "hr employees workforce dashboard",
    icon: Users,
  },
  {
    label: "Attendance",
    href: "/dashboard/workforce/attendance",
    loader: "pulse",
    section: "workforce",
    keywords: "clock in clock out shifts",
    icon: AlarmClock,
  },
  {
    label: "Duty Schedule",
    href: "/dashboard/workforce/schedule",
    loader: "unfold",
    section: "workforce",
    keywords: "roster shift calendar",
    icon: CalendarCheck,
  },
  {
    label: "Payroll",
    href: "/dashboard/workforce/payroll",
    loader: "draw",
    section: "workforce",
    keywords: "salary payslip overtime",
    icon: Wallet,
  },
  {
    label: "Leave",
    href: "/dashboard/workforce/leave",
    loader: "breathe",
    section: "workforce",
    keywords: "time off absence",
    icon: UserCheck,
  },
  {
    label: "Tasks",
    href: "/dashboard/workforce/tasks",
    loader: "sequence",
    section: "workforce",
    keywords: "checklist assign",
    icon: ListChecks,
  },
  {
    label: "Announcements",
    href: "/dashboard/workforce/announcements",
    loader: "pulse",
    section: "workforce",
    keywords: "notice chat team news",
    icon: MessageSquareHeart,
  },
  {
    label: "HR Documents",
    href: "/dashboard/workforce/documents",
    loader: "unfold",
    section: "workforce",
    keywords: "cv resume contracts certificates",
    icon: ClipboardCheck,
  },
  {
    label: "Marketing Studio",
    href: "/dashboard/marketing",
    loader: "pulse",
    section: "marketing",
    keywords: "ai post poster social media instagram facebook",
    icon: Sparkles,
  },
  {
    label: "My Designs",
    href: "/dashboard/marketing/designs",
    loader: "sequence",
    section: "marketing",
    keywords: "saved posters drafts",
    icon: Boxes,
  },
  {
    label: "Templates",
    href: "/dashboard/marketing/templates",
    loader: "unfold",
    section: "marketing",
    keywords: "poster templates styles",
    icon: ListChecks,
  },
  {
    label: "Campaigns",
    href: "/dashboard/marketing/campaigns",
    loader: "breathe",
    section: "marketing",
    keywords: "promotions offers ads",
    icon: BarChart3,
  },
  {
    label: "Brand Kit",
    href: "/dashboard/marketing/brand-kit",
    loader: "pulse",
    section: "marketing",
    keywords: "logo colors fonts brand",
    icon: SlidersHorizontal,
  },
  {
    label: "AI Usage",
    href: "/dashboard/marketing/usage",
    loader: "draw",
    section: "marketing",
    keywords: "gemini tokens cost",
    icon: ChartColumn,
  },
  {
    label: "Marketing Settings",
    href: "/dashboard/marketing/settings",
    loader: "spin",
    section: "marketing",
    keywords: "ai provider keys",
    icon: Cog,
  },
  {
    label: "Settings",
    href: "/dashboard/settings",
    loader: "spin",
    section: "restaurant",
    keywords: "theme appearance tax wifi",
    icon: Settings,
  },
  {
    label: "Security",
    href: "/dashboard/security",
    loader: "pulse",
    section: "restaurant",
    keywords: "password two-factor devices sign out",
    icon: ShieldCheck,
  },
  {
    label: "FAQ & Help",
    href: "/dashboard/faq",
    loader: "pulse",
    section: "help",
    keywords: "support questions",
    icon: HelpCircle,
  },
  {
    label: "About TableOS",
    href: "/dashboard/about",
    loader: "ripple",
    section: "help",
    keywords: "guide",
    icon: Info,
  },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    label: "Platform Overview",
    href: "/admin",
    loader: "breathe",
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

export function isNavItemActive(
  pathname: string,
  href: string,
  items: readonly NavItem[] = RESTAURANT_NAV_ITEMS
) {
  const winner = findActiveNavHref(pathname, items);
  if (!winner) return false;
  return normalizeRoutePath(winner.href) === normalizeRoutePath(href);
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

function ActiveBar({ collapsed }: { collapsed: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-amber-500",
        collapsed ? "-left-2" : "-left-3"
      )}
    />
  );
}

function NavLink({
  item,
  isActive,
  collapsed,
  onNavigate,
  order,
  slides,
}: {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
  /** Position in the entrance sequence. */
  order: number;
  /** A shared indicator draws the active background. */
  slides: boolean;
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
      style={{ "--i": order } as React.CSSProperties}
      className={cn(
        "nav-enter motion-collapse group relative flex h-10 cursor-pointer items-center rounded-xl text-sm font-medium transition-[color,background-color,padding] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500",
        isActive
          ? cn("text-white", !slides && "bg-zinc-900 shadow-xs")
          : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100",
        collapsed ? "px-[22px]" : "px-3"
      )}
    >
      {isActive && !slides && <ActiveBar collapsed={collapsed} />}
      <span key={String(collapsed)} className="nav-icon flex shrink-0">
        <Icon
          className={cn(
            "h-4.5 w-4.5 transition-colors",
            isActive
              ? "text-amber-400"
              : "text-zinc-500 group-hover:text-amber-600 dark:text-zinc-400 dark:group-hover:text-amber-400"
          )}
        />
      </span>
      <span
        className={cn(
          "motion-collapse min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity,margin]",
          collapsed ? "ml-0 max-w-0 opacity-0" : "ml-3 max-w-48 flex-1 opacity-100"
        )}
      >
        <span key={String(collapsed)} className={cn("block truncate", !collapsed && "nav-label")}>
          {item.label}
        </span>
      </span>
      {!collapsed && (
        <>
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
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const allVisible = getVisibleNavItems(viewer, variant);
  const activeItem = findActiveNavHref(pathname, allVisible);
  const activeHref = activeItem ? normalizeRoutePath(activeItem.href) : null;
  const inventoryShown = inventoryOpen || collapsed || pathname.startsWith("/dashboard/inventory");
  const groups = groupBySection(allVisible).map((group) =>
    group.section === "inventory" && !inventoryShown ? { ...group, items: [] } : group
  );
  const [navRef, box] = useActiveIndicator<HTMLElement>('[aria-current="page"]');
  // Entrance order of every heading and link, top to bottom.
  const order = groups.flatMap(({ section, items }) => [section, ...items.map((item) => item.href)]);
  const activeOrder = order.findIndex(
    (key) => key.startsWith("/") && activeHref !== null && normalizeRoutePath(key) === activeHref
  );

  return (
    <nav
      ref={navRef}
      aria-label="Primary navigation"
      className={cn("relative", collapsed ? "space-y-3" : "space-y-5")}
    >
      {box && (
        <span
          aria-hidden="true"
          className="motion-indicator absolute top-0 left-0 !m-0 rounded-xl bg-zinc-900 shadow-xs"
          style={{ "--i": activeOrder, translate: `0 ${box.top}px`, width: box.width, height: box.height } as React.CSSProperties}
        >
          <ActiveBar collapsed={collapsed} />
        </span>
      )}
      {groups.map(({ section, items }) => (
        <div key={section} role="group" aria-label={NAV_SECTION_LABELS[section]} className="space-y-1">
          {section === "inventory" && !collapsed ? (
            <button
              type="button"
              aria-expanded={inventoryShown}
              onClick={() => setInventoryOpen(!inventoryShown)}
              style={{ "--i": order.indexOf(section) } as React.CSSProperties}
              className="nav-enter flex w-full cursor-pointer items-center justify-between px-3 pb-1 text-[11px] font-semibold text-zinc-500 hover:text-zinc-900"
            >
              {NAV_SECTION_LABELS[section]}
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", inventoryShown && "rotate-180")} />
            </button>
          ) : (
            <p
              style={{ "--i": order.indexOf(section) } as React.CSSProperties}
              className={cn(
                "nav-enter motion-collapse truncate px-3 text-[11px] font-semibold text-zinc-500 transition-[max-height,opacity,padding,margin]",
                collapsed ? "-mb-1 max-h-0 pb-0 opacity-0" : "max-h-6 pb-1 opacity-100"
              )}
            >
              {NAV_SECTION_LABELS[section]}
            </p>
          )}
          {items.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              isActive={activeHref !== null && normalizeRoutePath(item.href) === activeHref}
              collapsed={collapsed}
              onNavigate={onNavigate}
              order={order.indexOf(item.href)}
              slides={box !== null}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}
