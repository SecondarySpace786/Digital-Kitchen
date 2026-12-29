"use client";

import React, { useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { moveFavourite } from "@/lib/navigation/favourites";
import type { NavEntry } from "@/lib/navigation/items";
import { cn } from "@/lib/utils";
import { HEADING } from "./NavGroup";
import { FOCUS_RING, NavRow } from "./NavRow";

function Arrange({ item, index, count }: { item: NavEntry; index: number; count: number }) {
  const { favourites, arrangeFavourites, toggleFavourite } = useNavigation();
  const move = (step: -1 | 1) => arrangeFavourites(moveFavourite(favourites.map((f) => f.href), item.href, step));
  const button = cn("inline-flex h-8 w-7 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-amber-600 disabled:pointer-events-none disabled:opacity-30 dark:hover:bg-zinc-800", FOCUS_RING);
  return (
    <div className="flex h-10 items-center rounded-xl pl-3 pr-1 text-sm font-medium text-zinc-700 dark:text-zinc-300">
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      <button type="button" className={button} disabled={index === 0} onClick={() => move(-1)} aria-label={`Move ${item.label} up`}><ArrowUp className="h-3.5 w-3.5" /></button>
      <button type="button" className={button} disabled={index === count - 1} onClick={() => move(1)} aria-label={`Move ${item.label} down`}><ArrowDown className="h-3.5 w-3.5" /></button>
      <button type="button" className={button} onClick={() => toggleFavourite(item)} aria-label={`Remove ${item.label} from favourites`}><X className="h-3.5 w-3.5" /></button>
    </div>
  );
}

/** Pinned pages. Hidden while there are none. */
export function FavouritesList({ order, onNavigate }: { order: number; onNavigate?: () => void }) {
  const { favourites } = useNavigation();
  const [arranging, setArranging] = useState(false);
  if (favourites.length === 0) return null;
  return (
    <div role="group" aria-label="Favourites" className="motion-fade-in">
      <div className={cn("flex items-center justify-between px-3 pb-1", HEADING)}>
        <span>Favourites</span>
        <button type="button" onClick={() => setArranging(!arranging)} aria-pressed={arranging}
          className={cn("-my-1 cursor-pointer rounded-md px-1.5 py-1 hover:text-amber-600", FOCUS_RING)}>
          {arranging ? "Done" : "Edit"}
        </button>
      </div>
      <div className="space-y-1">
        {favourites.map((item, index) => arranging
          ? <Arrange key={item.href} item={item} index={index} count={favourites.length} />
          : <NavRow key={item.href} item={item} order={order + index} onNavigate={onNavigate} />)}
      </div>
    </div>
  );
}
