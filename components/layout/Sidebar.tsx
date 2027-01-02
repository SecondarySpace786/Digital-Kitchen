"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Search,
  Store,
  X,
  Utensils,
} from "lucide-react";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { openSearch } from "@/components/layout/GlobalHeaderSearch";
import { Navigation, type AccordionProps } from "@/components/layout/Navigation";
import { navIcon } from "@/components/layout/nav-icons";
import { NavGroup } from "@/components/layout/NavGroup";
import { FOCUS_RING, NavRow, rowTone } from "@/components/layout/NavRow";
import { RailFlyouts, RailGroup, RailLink, RailNavigation } from "@/components/layout/RailNavigation";
import { useAccordion } from "@/components/layout/useAccordion";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { useConnectionStatus } from "@/components/realtime/hooks";
import { connectionLabel, LiveStatusDot } from "@/components/ui/LiveStatusDot";
import { landingOf, type AccessSubject } from "@/lib/access";
import { cn } from "@/lib/utils";
import { NAV_SECTION_LABELS } from "@/lib/navigation/items";
import { BranchSwitcher, type Place } from "@/features/organization/BranchSwitcher";

interface SidebarProps {
  restaurantName: string | null;
  restaurantSlug: string | null;
  viewer: AccessSubject;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  variant?: "restaurant" | "admin";
  place?: Place | null;
  userId?: string;
}

function WorkspaceCard({
  restaurantName,
  variant,
}: Pick<SidebarProps, "restaurantName" | "variant">) {
  const isAdmin = variant === "admin";
  const status = useConnectionStatus();

  return (
    <div
      style={{ "--i": 1 } as React.CSSProperties}
      className="nav-enter nav-label mx-3 mt-4 shrink-0 rounded-xl border border-zinc-200/80 bg-[#f8f7f4] p-3"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
          <Store className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-zinc-900">
            {isAdmin ? "Super Admin Workspace" : restaurantName ?? "My Restaurant"}
          </p>
          <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <LiveStatusDot status={status} className="h-1.5 w-1.5" />
            <span className="truncate">
              {isAdmin && status === "connected" ? "Global SaaS Scope" : connectionLabel(status)}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

const STORE_LABEL = "Open online store";

/** Settings, help and the online store: always in reach below the scrolling links. */
function Utilities({ slug, collapsed, ...accordion }: AccordionProps & { slug: string | null; collapsed: boolean }) {
  const { links, activeRoot } = useNavigation();
  const settings = links.filter((link) => link.section === "settings");
  const help = links.filter((link) => link.section === "help");

  if (collapsed) {
    return (
      <div className="shrink-0 space-y-1 border-t border-zinc-100 p-2">
        {settings.map((link) => (
          <RailLink key={link.href} label={link.label} href={link.href} icon={navIcon(link.icon)} order={12} isActive={link === activeRoot} />
        ))}
        <RailGroup id="help" label={NAV_SECTION_LABELS.help} links={help} order={13} />
        {slug && <RailLink label={STORE_LABEL} href={`/delivery/${slug}`} icon={ExternalLink} order={14} newTab />}
      </div>
    );
  }
  return (
    <div className="shrink-0 border-t border-zinc-100 px-3 py-2">
      {settings.map((link) => (
        <NavRow key={link.href} item={link} order={12} isActive={link === activeRoot} onNavigate={accordion.onNavigate} />
      ))}
      <NavGroup section="help" links={help} order={13} open={accordion.expandedGroup === "help"}
        onToggle={() => accordion.onToggleGroup("help")} onNavigate={accordion.onNavigate} />
      {slug && (
        <Link
          href={`/delivery/${slug}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={accordion.onNavigate}
          aria-label={`${STORE_LABEL} (opens in a new tab)`}
          style={{ "--i": 14 } as React.CSSProperties}
          className={cn("nav-enter flex h-10 items-center justify-between gap-3 rounded-xl px-3 text-sm font-medium transition-colors", FOCUS_RING, rowTone(false))}
        >
          <span className="nav-label truncate">{STORE_LABEL}</span>
          <ExternalLink className="h-4 w-4 shrink-0" />
        </Link>
      )}
    </div>
  );
}

const ACCORDION_MS = 320;

/** Scrolls only the sidebar, and only as far as needed. */
function reveal(container: HTMLElement | null, selector: string) {
  const target = container?.querySelector<HTMLElement>(selector);
  if (!container?.clientHeight || !target?.offsetHeight) return;
  const [box, row] = [container.getBoundingClientRect(), target.getBoundingClientRect()];
  if (row.top < box.top || row.height > box.height) container.scrollBy({ top: row.top - box.top - 8 });
  else if (row.bottom > box.bottom) container.scrollBy({ top: row.bottom - box.bottom + 8 });
}

export function Sidebar({
  restaurantName,
  restaurantSlug,
  viewer,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  variant = "restaurant",
  place,
  userId = "",
}: SidebarProps) {
  const { activeRoot } = useNavigation();
  const [expandedGroup, onToggleGroup] = useAccordion();
  // The full entrance belongs to the first load; later toggles only reveal labels.
  const [intro, setIntro] = useState(true);
  const toggle = () => {
    setIntro(false);
    onToggleCollapse();
  };
  const desktopScroll = useRef<HTMLDivElement>(null);
  const mobileScroll = useRef<HTMLDivElement>(null);
  // A link to a page the viewer cannot open makes the router prefetch redirects forever.
  const homeHref = viewer ? landingOf(viewer) : "/dashboard";

  const revealBoth = (selector: string) =>
    [desktopScroll, mobileScroll].forEach((ref) => reveal(ref.current, selector));
  useEffect(() => {
    // Rows reach their final place once the groups have finished opening and closing.
    const timer = setTimeout(() => revealBoth('[aria-current="page"]'), ACCORDION_MS);
    return () => clearTimeout(timer);
  }, [activeRoot?.href, mobileOpen, collapsed]);
  useEffect(() => {
    if (!expandedGroup) return;
    const timer = setTimeout(() => revealBoth(`[data-nav-group="${expandedGroup}"]`), ACCORDION_MS);
    return () => clearTimeout(timer);
  }, [expandedGroup]);

  const sidebarContent = (isMobile: boolean) => {
    const rail = !isMobile && collapsed;
    const accordion = { expandedGroup, onToggleGroup, onNavigate: isMobile ? onCloseMobile : undefined };
    return (
    <div className="flex h-full flex-col bg-white border-r border-zinc-200">
      {/* Brand header */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-4",
          rail && "justify-center px-2"
        )}
      >
        <Link
          href={variant === "admin" ? "/admin" : homeHref}
          className="nav-enter flex items-center gap-2.5 min-w-0"
          onClick={isMobile ? onCloseMobile : undefined}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shadow-xs">
            <Utensils className="h-4.5 w-4.5" />
          </div>
          {(isMobile || !collapsed) && (
            <div className="nav-label min-w-0">
              <p className="text-sm font-bold tracking-tight text-zinc-900 truncate">
                TableOS
              </p>
              <p className="text-[11px] font-medium text-zinc-500 truncate">
                {variant === "admin" ? "Platform Control" : "Restaurant OS"}
              </p>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation drawer"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      <div
        className={cn(
          "motion-collapse grid shrink-0 transition-[grid-template-rows,opacity]",
          rail ? "invisible grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"
        )}
      >
        <div className="overflow-hidden">
          {place ? <BranchSwitcher place={place} userId={userId} watch={!isMobile} /> : <WorkspaceCard restaurantName={restaurantName} variant={variant} />}
          {variant === "restaurant" && (
            <button
              type="button"
              onClick={() => {
                if (isMobile) onCloseMobile();
                openSearch();
              }}
              aria-label="Search pages, settings and records (Ctrl+K)"
              className="mx-3 mt-2.5 flex h-8.5 w-[calc(100%-1.5rem)] items-center justify-between rounded-xl border border-zinc-200 bg-[#f8f7f4] px-2.5 text-xs text-zinc-400 hover:border-amber-300 hover:text-zinc-600 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                Search menu...
              </span>
              <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-zinc-500">
                Ctrl K
              </kbd>
            </button>
          )}
        </div>
      </div>

      <div
        ref={isMobile ? mobileScroll : desktopScroll}
        className={cn(
          "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain scroll-smooth px-3 py-4 [scrollbar-color:rgb(113_113_122/0.3)_transparent] [scrollbar-width:thin]",
          rail && "px-2"
        )}
      >
        {rail ? <RailNavigation /> : <Navigation {...accordion} />}
      </div>

      {variant === "restaurant" && <Utilities {...accordion} slug={viewer.branchKind === "WAREHOUSE" ? null : restaurantSlug} collapsed={rail} />}
    </div>
    );
  };

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        data-sidebar-intro={intro}
        className={cn(
          "motion-collapse hidden lg:block shrink-0 transition-[width]",
          collapsed ? "w-20" : "w-68"
        )}
      >
        <div className="sticky top-0 h-screen"><RailFlyouts>{sidebarContent(false)}</RailFlyouts></div>
      </aside>

      <MobileDrawer open={mobileOpen} onClose={onCloseMobile}>
        {sidebarContent(true)}
      </MobileDrawer>
    </>
  );
}
