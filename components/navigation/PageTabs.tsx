"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { NavBadge } from "@/components/layout/NavRow";
import { tabsOf } from "@/lib/navigation/items";
import { cn } from "@/lib/utils";

/** Tabs that join related pages under one sidebar link. Each tab has its own address. */
export function PageTabs() {
  const { active, items, activeRoot, badges } = useNavigation();
  const bar = useRef<HTMLElement>(null);
  const tabs = tabsOf(active, items);

  useEffect(() => {
    const tab = bar.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar.current && tab) bar.current.scrollLeft = tab.offsetLeft - (bar.current.clientWidth - tab.offsetWidth) / 2;
  }, [active?.href]);

  if (!activeRoot || tabs.length === 0) return null;
  return (
    <div className="px-4 pt-5 sm:px-6 lg:px-8 print:hidden">
      <nav ref={bar} aria-label={`${activeRoot.label} sections`}
        className="relative flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1 [scrollbar-width:none]">
        {tabs.map((tab) => {
          const current = tab === active;
          return (
            <Link key={tab.href} href={tab.href} aria-current={current ? "page" : undefined}
              className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500",
                current ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900")}>
              {tab.tab ?? tab.label}
              {tab !== activeRoot && <NavBadge count={badges[tab.href] ?? 0} />}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
