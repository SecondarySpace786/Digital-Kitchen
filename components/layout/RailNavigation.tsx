"use client";

import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { sumBadges } from "@/lib/navigation/badges";
import { MAIN_GROUPS, NAV_SECTION_LABELS, type NavEntry, type NavSection } from "@/lib/navigation/items";
import { cn } from "@/lib/utils";
import { GROUP_ICONS, navIcon, type NavIcon } from "./nav-icons";
import { ActiveBar, FOCUS_RING, NavBadge, rowIconTone, rowTone } from "./NavRow";

const EDGE = 8;
const LEAVE_MS = 180;

interface FlyoutControl {
  openId: string | null;
  open: (id: string) => void;
  close: () => void;
  closeSoon: () => void;
  stay: () => void;
}

const FlyoutContext = createContext<FlyoutControl | null>(null);

/** Keeps at most one flyout or tooltip open across the whole rail. */
export function RailFlyouts({ children }: { children: React.ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stay = useCallback(() => clearTimeout(timer.current), []);
  const control = useMemo(() => ({
    open: (id: string) => { stay(); setOpenId(id); },
    close: () => { stay(); setOpenId(null); },
    closeSoon: () => { stay(); timer.current = setTimeout(() => setOpenId(null), LEAVE_MS); },
    stay,
  }), [stay]);
  useEffect(() => stay, [stay]);
  return <FlyoutContext value={{ openId, ...control }}>{children}</FlyoutContext>;
}

/** Drawn on the page body, so no scrolling parent can clip it, and kept inside the window. */
function Beside({ anchor, className, children, ...props }: React.HTMLAttributes<HTMLDivElement> & { anchor: React.RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [box, from] = [ref.current, anchor.current?.getBoundingClientRect()];
    if (!box || !from) return;
    const middle = from.top + from.height / 2 - Math.min(box.offsetHeight, from.height) / 2;
    box.style.top = `${Math.max(EDGE, Math.min(middle, window.innerHeight - box.offsetHeight - EDGE))}px`;
    box.style.left = `${from.right + EDGE}px`;
  });
  return createPortal(
    <div {...props} ref={ref} className={cn("motion-from-left fixed z-50 border border-zinc-200 bg-white shadow-xl", className)}>{children}</div>,
    document.body
  );
}

const RAIL_BUTTON = "group relative flex h-10 w-full cursor-pointer items-center justify-center rounded-xl transition-colors duration-200";

function RailIcon({ icon: Icon, isActive, count }: { icon: NavIcon; isActive: boolean; count: number }) {
  return (
    <>
      {isActive && <ActiveBar className="-left-2" />}
      <Icon className={cn("nav-icon h-4.5 w-4.5 transition-colors duration-200", rowIconTone(isActive))} />
      <NavBadge count={count} className="absolute right-1.5 top-0.5" />
    </>
  );
}

export function RailLink({ label, icon, href, order, isActive = false, count = 0, newTab = false }: {
  label: string; icon: NavIcon; href: string; order: number; isActive?: boolean; count?: number; newTab?: boolean;
}) {
  const id = useId();
  const flyout = useContext(FlyoutContext)!;
  const anchor = useRef<HTMLAnchorElement>(null);
  return (
    <>
      <Link ref={anchor} href={href} aria-label={newTab ? `${label} (opens in a new tab)` : label} aria-current={isActive ? "page" : undefined}
        {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        onMouseEnter={() => flyout.open(id)} onMouseLeave={flyout.close}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && flyout.open(id)} onBlur={flyout.close} onClick={flyout.close}
        onKeyDown={(e) => e.key === "Escape" && flyout.close()}
        style={{ "--i": order } as React.CSSProperties}
        className={cn("nav-enter", RAIL_BUTTON, FOCUS_RING, rowTone(isActive))}>
        <RailIcon icon={icon} isActive={isActive} count={count} />
      </Link>
      {flyout.openId === id && (
        <Beside anchor={anchor} role="tooltip" className="pointer-events-none rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-900">{label}</Beside>
      )}
    </>
  );
}

export function RailGroup({ id, label, links, order }: { id: NavSection | "favourites"; label: string; links: NavEntry[]; order: number }) {
  const { activeRoot, badges } = useNavigation();
  const flyout = useContext(FlyoutContext)!;
  const { openId, close, stay, closeSoon } = flyout;
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [focusFirst, setFocusFirst] = useState(false);
  const isOpen = openId === id;
  const isActive = id !== "favourites" && activeRoot?.section === id;

  useEffect(() => {
    if (!isOpen) return;
    if (focusFirst) menu.current?.querySelector("a")?.focus();
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", close);
    };
  }, [isOpen, focusFirst, close]);

  const show = (options: { pinned: boolean; focus: boolean }) => {
    setPinned(options.pinned);
    setFocusFirst(options.focus);
    flyout.open(id);
  };
  const dismiss = () => {
    close();
    button.current?.focus();
  };

  const onMenuKey = (e: React.KeyboardEvent) => {
    const items = [...menu.current!.querySelectorAll("a")];
    const at = items.indexOf(document.activeElement as HTMLAnchorElement);
    const target = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (target !== undefined) items[(target + items.length) % items.length]?.focus();
    else if (["Escape", "ArrowLeft", "Tab"].includes(e.key)) dismiss();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      <button ref={button} type="button" aria-label={label} aria-expanded={isOpen} aria-controls={isOpen ? menuId : undefined}
        onPointerEnter={(e) => { if (e.pointerType === "mouse" && !isOpen) show({ pinned: false, focus: false }); else stay(); }}
        onPointerLeave={(e) => e.pointerType === "mouse" && !pinned && closeSoon()}
        onClick={(e) => (isOpen && pinned ? close() : show({ pinned: true, focus: e.detail === 0 }))}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
          if (e.key !== "ArrowRight" && e.key !== "ArrowDown") return;
          e.preventDefault();
          show({ pinned: true, focus: true });
        }}
        style={{ "--i": order } as React.CSSProperties}
        className={cn("nav-enter", RAIL_BUTTON, FOCUS_RING, rowTone(isActive), isOpen && !isActive && "bg-zinc-100 dark:bg-zinc-800/80")}>
        <RailIcon icon={GROUP_ICONS[id] ?? navIcon("")} isActive={isActive} count={id === "favourites" ? 0 : sumBadges(badges, links.map((l) => l.href))} />
      </button>
      {isOpen && (
        <Beside anchor={button} className="max-h-[calc(100dvh-1rem)] w-60 overflow-y-auto rounded-2xl p-2"
          onPointerEnter={stay} onPointerLeave={(e) => e.pointerType === "mouse" && !pinned && closeSoon()}>
          <div ref={menu} id={menuId} role="group" aria-label={label} onKeyDown={onMenuKey}>
            <p className="px-3 pb-1 pt-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">{label}</p>
            <div className="space-y-1">
              {links.map((link) => {
                const Icon = navIcon(link.icon);
                const current = link === activeRoot && id !== "favourites";
                return (
                  <Link key={link.href} href={link.href} onClick={close} aria-current={current ? "page" : undefined}
                    className={cn("group flex h-10 items-center rounded-xl px-3 text-sm font-medium transition-colors", FOCUS_RING, rowTone(current))}>
                    <Icon className={cn("h-4.5 w-4.5 shrink-0", rowIconTone(current))} />
                    <span className="ml-3 min-w-0 flex-1 truncate">{link.label}</span>
                    <NavBadge count={badges[link.href] ?? 0} />
                  </Link>
                );
              })}
            </div>
          </div>
        </Beside>
      )}
    </>
  );
}

/** The scrolling part of the collapsed sidebar: one icon per link or group. */
export function RailNavigation() {
  const { links, activeRoot, favourites, badges, variant } = useNavigation();
  const direct = links.filter((link) => link.section === "quick" || link.section === "platform");
  return (
    <nav aria-label="Primary navigation" className="space-y-1">
      {direct.map((link, index) => (
        <RailLink key={link.href} label={link.label} href={link.href} icon={navIcon(link.icon)} order={index} isActive={link === activeRoot} count={badges[link.href]} />
      ))}
      {favourites.length > 0 && <RailGroup id="favourites" label="Favourites" links={favourites} order={direct.length} />}
      {variant === "restaurant" && MAIN_GROUPS.map((section, index) => {
        const items = links.filter((link) => link.section === section);
        return items.length > 0 && <RailGroup key={section} id={section} label={NAV_SECTION_LABELS[section]} links={items} order={direct.length + 1 + index} />;
      })}
    </nav>
  );
}
