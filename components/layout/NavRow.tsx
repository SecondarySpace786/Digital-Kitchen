"use client";

import React, { createElement } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { formatBadge } from "@/lib/navigation/badges";
import type { NavEntry } from "@/lib/navigation/items";
import { cn } from "@/lib/utils";
import { navIcon } from "./nav-icons";

export const rowTone = (isActive: boolean) =>
  isActive
    ? "bg-zinc-900 text-white shadow-xs"
    : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100";

export const rowIconTone = (isActive: boolean) =>
  isActive ? "text-amber-400" : "text-zinc-500 group-hover:text-amber-600 dark:text-zinc-400 dark:group-hover:text-amber-400";

export const FOCUS_RING = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500";

export function ActiveBar({ className = "-left-3" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("pointer-events-none absolute top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-amber-500", className)} />
  );
}

export function NavBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      key={count}
      aria-label={`${count} waiting`}
      className={cn("motion-pop inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-none tabular-nums text-zinc-950", className)}
    >
      {formatBadge(count)}
    </span>
  );
}

function PinButton({ item, onDark }: { item: NavEntry; onDark: boolean }) {
  const { isFavourite, toggleFavourite } = useNavigation();
  const pinned = isFavourite(item.href);
  return (
    <button
      type="button"
      onClick={() => toggleFavourite(item)}
      aria-pressed={pinned}
      aria-label={pinned ? `Remove ${item.label} from favourites` : `Add ${item.label} to favourites`}
      title={pinned ? "Remove from favourites" : "Add to favourites"}
      className={cn(
        "absolute inset-y-0 right-0 z-10 inline-flex w-7 cursor-pointer items-center justify-center rounded-r-xl hover:text-amber-500 [@media(hover:none)]:opacity-100",
        FOCUS_RING, "focus-visible:opacity-100",
        onDark ? "text-zinc-400" : "text-zinc-400 dark:text-zinc-500",
        pinned ? "text-amber-500 opacity-100" : "opacity-0 group-hover/row:opacity-100"
      )}
    >
      <Star className={cn("h-3 w-3", pinned && "fill-current")} />
    </button>
  );
}

/** One sidebar link. Its background and orange bar are part of the row, so they can never separate from it. */
export function NavRow({ item, order, isActive = false, inGroup = false, pinnable = true, onNavigate }: {
  item: NavEntry;
  /** Place in the one-by-one entrance. */
  order: number;
  isActive?: boolean;
  inGroup?: boolean;
  pinnable?: boolean;
  onNavigate?: () => void;
}) {
  const { badges } = useNavigation();
  return (
    <div
      style={{ "--i": order } as React.CSSProperties}
      className={cn("group/row relative", inGroup ? "nav-reveal" : "nav-enter")}
    >
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "group relative flex h-10 cursor-pointer items-center rounded-xl pl-3 text-sm font-medium transition-colors duration-200",
          pinnable ? "pr-7" : "pr-3", FOCUS_RING, rowTone(isActive)
        )}
      >
        {isActive && <ActiveBar />}
        {createElement(navIcon(item.icon), { className: cn("nav-icon h-4.5 w-4.5 shrink-0 transition-colors duration-200", rowIconTone(isActive)) })}
        <span className="nav-label ml-3 min-w-0 flex-1 truncate">{item.label}</span>
        <NavBadge count={badges[item.href] ?? 0} className="ml-1.5" />
      </Link>
      {pinnable && <PinButton item={item} onDark={isActive} />}
    </div>
  );
}
