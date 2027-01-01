"use client";

import { loadJson } from "@/lib/realtime/load";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useLiveData } from "@/components/realtime/hooks";
import { useToast } from "@/components/ui/ToastProvider";
import type { AccessSubject } from "@/lib/access";
import { findActiveNavHref, topLevelItems, trailOf } from "@/lib/nav-match";
import type { NavBadges } from "@/lib/navigation/badges";
import { cleanFavourites, MAX_FAVOURITES, toggleFavourite } from "@/lib/navigation/favourites";
import { visibleNav, type NavEntry } from "@/lib/navigation/items";
import { TOPICS } from "@/lib/realtime/topics";

interface NavigationState {
  variant: "restaurant" | "admin";
  /** Every destination this person may open, tabs included. */
  items: NavEntry[];
  /** The destinations listed in the sidebar. */
  links: NavEntry[];
  active: NavEntry | null;
  /** The sidebar destination that holds the active page or tab. */
  activeRoot: NavEntry | null;
  badges: NavBadges;
  favourites: NavEntry[];
  isFavourite: (href: string) => boolean;
  toggleFavourite: (item: NavEntry) => void;
  arrangeFavourites: (hrefs: string[]) => void;
}

const NavigationContext = createContext<NavigationState | null>(null);

export function useNavigation() {
  const value = useContext(NavigationContext);
  if (!value) throw new Error("useNavigation needs a NavigationProvider");
  return value;
}

function useBadges(enabled: boolean): NavBadges {
  const [badges, setBadges] = useState<NavBadges>({});
  const refresh = useLiveData(enabled ? TOPICS.navBadges : [], async () => {
    if (!enabled) return;
    setBadges((await loadJson<{ badges: NavBadges }>("/api/navigation/badges")).badges);
  }, { relaxed: true });
  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);
  return badges;
}

function readLocal(key: string): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** Pinned addresses, stored on the server, or in this browser per person and restaurant. */
function useFavouriteHrefs(stored: string[] | null, storageKey: string) {
  const { toast } = useToast();
  // Read from the page once per person and restaurant. A page refresh can carry an older list,
  // so later changes only come from this hook and its live updates.
  const [held, setHeld] = useState({ storageKey, hrefs: stored });
  if (held.storageKey !== storageKey) setHeld({ storageKey, hrefs: stored });
  const setHrefs = useCallback((next: string[]) => setHeld({ storageKey, hrefs: next }), [storageKey]);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const edits = useRef(0);
  const onServer = stored !== null;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage cannot be read while rendering
    if (!onServer) setHrefs(readLocal(storageKey));
  }, [onServer, storageKey, setHrefs]);

  const reload = useCallback(async () => {
    if (!onServer || pending.current > 0) return;
    const seen = edits.current;
    const res = await fetch("/api/navigation/favourites", { cache: "no-store" });
    const reply = res.ok ? ((await res.json()).favourites as string[] | null) : null;
    // An answer that was already on its way when something was pinned is out of date.
    if (reply && edits.current === seen) setHrefs(reply);
  }, [onServer, setHrefs]);
  useLiveData(TOPICS.favourites, reload);

  const save = (next: string[]) => {
    edits.current += 1;
    setHrefs(next);
    if (!onServer) {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Kept for this visit only.
      }
      return;
    }
    pending.current += 1;
    // One request at a time, so quick changes are stored in the order they were made.
    saving.current = saving.current.then(async () => {
      const res = await fetch("/api/navigation/favourites", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favourites: next }),
      }).catch(() => null);
      pending.current -= 1;
      if (res?.ok) return;
      toast({ variant: "error", title: "Favourites were not saved" });
      await reload().catch(() => {});
    });
  };

  return [held.hrefs ?? [], save] as const;
}

export function NavigationProvider({
  viewer, variant = "restaurant", userId, workspace, storedFavourites, children,
}: {
  viewer: AccessSubject;
  variant?: "restaurant" | "admin";
  userId: string;
  workspace: string | null;
  storedFavourites: string[] | null;
  children: React.ReactNode;
}) {
  const { toast } = useToast();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const items = useMemo(() => visibleNav(viewer, variant), [viewer, variant]);
  const links = useMemo(() => topLevelItems(items), [items]);
  const active = useMemo(() => findActiveNavHref(`${pathname}?${query}`, items), [pathname, query, items]);
  const badges = useBadges(variant === "restaurant");
  const [hrefs, save] = useFavouriteHrefs(storedFavourites, `tableos_favourites:${workspace ?? "none"}:${userId}`);

  // Rebuilt from what may be opened now, so a lost permission removes its favourite at once.
  const allowed = cleanFavourites(hrefs, new Set(items.map((item) => item.href)));
  const favourites = allowed.map((href) => items.find((item) => item.href === href)!);

  const value: NavigationState = {
    variant,
    items,
    links,
    active,
    activeRoot: trailOf(active, items)[0] ?? null,
    badges,
    favourites,
    isFavourite: (href) => allowed.includes(href),
    toggleFavourite: (item) => {
      const next = toggleFavourite(allowed, item.href);
      if (next) save(next);
      else toast({ variant: "info", title: `Up to ${MAX_FAVOURITES} favourites`, description: "Unpin one to make room." });
    },
    arrangeFavourites: save,
  };
  return <NavigationContext value={value}>{children}</NavigationContext>;
}
