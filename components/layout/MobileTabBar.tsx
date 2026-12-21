"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { LayoutGrid } from "lucide-react";
import { getVisibleNavItems, isNavItemActive } from "@/components/layout/Navigation";
import { cn } from "@/lib/utils";

/** Pages floor staff reach for most, in priority order. */
const TAB_PRIORITY = [
  "/dashboard",
  "/dashboard/floor-map",
  "/dashboard/orders",
  "/dashboard/kitchen",
  "/dashboard/payments",
  "/dashboard/bookings",
];

interface MobileTabBarProps {
  role: UserRole;
  onOpenMore: () => void;
}

/** Thumb-reach navigation for phones; the full menu stays one tap away under "More". */
export function MobileTabBar({ role, onOpenMore }: MobileTabBarProps) {
  const pathname = usePathname();
  const visible = getVisibleNavItems(role);
  const tabs = TAB_PRIORITY.map((href) => visible.find((item) => item.href === href))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, 4);

  const tabClass = (active: boolean) =>
    cn(
      "flex flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-medium transition-colors",
      active ? "text-zinc-900" : "text-zinc-500"
    );

  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-[color-mix(in_oklab,var(--surface)_92%,transparent)] px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl lg:hidden"
    >
      <ul className="flex items-stretch gap-1">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(pathname, item.href);
          return (
            <li key={item.href} className="flex flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={tabClass(active)}
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    active && "bg-amber-100 text-amber-800"
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="max-w-full truncate">{item.label.replace("Live ", "")}</span>
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button type="button" onClick={onOpenMore} className={tabClass(false)}>
            <span className="flex h-7 w-12 items-center justify-center rounded-full">
              <LayoutGrid className="h-[18px] w-[18px]" />
            </span>
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
