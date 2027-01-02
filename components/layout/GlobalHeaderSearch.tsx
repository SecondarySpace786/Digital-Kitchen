"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ClipboardList,
  CornerDownLeft,
  Loader2,
  QrCode,
  Search,
  Truck,
  Users,
} from "lucide-react";
import type { GlobalSearchResultItem } from "@/app/api/search/route";
import { navIcon } from "@/components/layout/nav-icons";
import { useGlobalSearch } from "@/components/layout/useGlobalSearch";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { mayLeave } from "@/components/navigation/unsaved";
import { breadcrumbsOf } from "@/lib/navigation/items";
import { highlightParts, searchItems } from "@/lib/navigation/search";
import { cn } from "@/lib/utils";

type Icon = React.ComponentType<{ className?: string }>;

const RECORD_META: Record<
  GlobalSearchResultItem["category"],
  { icon: Icon; page: string }
> = {
  TABLE: { icon: QrCode, page: "/dashboard/tables" },
  ORDER: { icon: ClipboardList, page: "/dashboard/orders" },
  DELIVERY: { icon: Truck, page: "/dashboard/delivery" },
  CUSTOMER: { icon: Users, page: "/dashboard/customers" },
};

const OPEN_EVENT = "tableos-open-search";

/** Opens the search palette from anywhere in the dashboard. */
export const openSearch = () => window.dispatchEvent(new Event(OPEN_EVENT));

function Highlighted({ text, query }: { text: string; query: string }) {
  return highlightParts(text, query).map(({ text: part, match }, index) =>
    match ? <mark key={index} className="rounded-sm bg-amber-200 text-inherit dark:bg-amber-500/40">{part}</mark> : part
  );
}

interface SearchEntry {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  badge?: string;
  href: string;
  icon: Icon;
}

const noSubscription = () => () => {};

/** Speed statistics name the element that was clicked, so its id must not contain a record number. */
const optionId = (index: number) => `global-search-option-${index}`;

/** Command palette (Ctrl/⌘+K): jump to any page or find live records. */
export function GlobalHeaderSearch() {
  const { items: navItems, links, variant } = useNavigation();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inBrowser = useSyncExternalStore(noSubscription, () => true, () => false);
  const { results, loading } = useGlobalSearch(query, open && variant === "restaurant");

  const close = () => setOpen(false);
  const show = () => {
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "k" || e.key === "/")) {
        e.preventDefault();
        setQuery("");
        setActiveIndex(0);
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onOpen = () => {
      setQuery("");
      setActiveIndex(0);
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = setTimeout(() => inputRef.current?.focus(), 40);
    return () => {
      document.body.style.overflow = previousOverflow;
      clearTimeout(timer);
    };
  }, [open]);

  // Before typing, the list is the sidebar; typing also finds tabs and settings.
  const pages: SearchEntry[] = (query.trim() ? searchItems(navItems, query) : links).map((item) => ({
    id: `page-${item.href}`,
    group: "Go to",
    title: item.label,
    subtitle: breadcrumbsOf(item, navItems).slice(0, -1).map((crumb) => crumb.label).join(" / "),
    href: item.href,
    icon: navIcon(item.icon),
  }));
  const records: SearchEntry[] = results
    .filter((item) => navItems.some((nav) => nav.href === RECORD_META[item.category].page))
    .map((item) => ({
      id: `record-${item.id}`,
      group: "Tables, orders and guests",
      title: item.title,
      subtitle: item.subtitle,
      badge: item.badge,
      href: item.href,
      icon: RECORD_META[item.category].icon,
    }));
  const entries = [...pages, ...records];
  const safeIndex = Math.min(activeIndex, Math.max(0, entries.length - 1));

  const select = (entry: SearchEntry | undefined) => {
    if (!entry || !mayLeave(entry.href)) return;
    close();
    router.push(entry.href);
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      select(entries[safeIndex]);
      return;
    }
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || entries.length === 0) return;
    e.preventDefault();
    const step = e.key === "ArrowDown" ? 1 : -1;
    const next = (safeIndex + step + entries.length) % entries.length;
    setActiveIndex(next);
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${next}"]`)
      ?.scrollIntoView({ block: "nearest" });
  };

  const palette = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      className={cn(
        "fixed inset-0 z-50 flex items-start justify-center p-3 pt-[12vh] duration-150",
        // Visibility only transitions on close, so the input can take focus at once.
        open ? "visible opacity-100 transition-opacity" : "invisible opacity-0 transition-all"
      )}
    >
      <div className="absolute inset-0 bg-zinc-950/40" onClick={close} aria-hidden="true" />
      <div
        className={cn(
          "relative w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl transition-transform duration-150",
          open ? "scale-100" : "scale-95"
        )}
      >
        <div className="flex items-center gap-3 border-b border-zinc-100 px-4">
          <Search className="h-4 w-4 shrink-0 text-amber-600" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="global-search-results"
            aria-activedescendant={entries[safeIndex] && optionId(safeIndex)}
            value={query}
            onKeyDown={onInputKeyDown}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search pages, settings, orders, guests"
            className="h-12 min-w-0 flex-1 !border-0 !bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400"
          />
          {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-400" />}
          <button
            type="button"
            onClick={close}
            className="rounded-md border border-zinc-200 px-1.5 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-50"
          >
            Esc
          </button>
        </div>

        <div
          ref={listRef}
          id="global-search-results"
          role="listbox"
          className="max-h-[min(60vh,420px)] overflow-y-auto p-2"
        >
          {entries.length === 0 && !loading && (
            <p className="px-3 py-10 text-center text-xs text-zinc-500">
              Nothing matches &ldquo;{query}&rdquo;.
            </p>
          )}
          {entries.map((entry, index) => {
            const EntryIcon = entry.icon;
            const isActive = index === safeIndex;
            return (
              <React.Fragment key={entry.id}>
                {entry.group !== entries[index - 1]?.group && (
                  <p className="px-3 pt-2 pb-1 text-[11px] font-medium text-zinc-400">
                    {entry.group}
                  </p>
                )}
                <button
                  id={optionId(index)}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  data-index={index}
                  onMouseMove={() => setActiveIndex(index)}
                  onClick={() => select(entry)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors",
                    isActive && "bg-zinc-100"
                  )}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
                    <EntryIcon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-zinc-900">
                      <Highlighted text={entry.title} query={query} />
                    </span>
                    {entry.subtitle && (
                      <span className="block truncate text-xs text-zinc-500">{entry.subtitle}</span>
                    )}
                  </span>
                  {entry.badge && (
                    <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                      {entry.badge}
                    </span>
                  )}
                  {isActive && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" />}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center gap-4 border-t border-zinc-100 bg-zinc-50 px-4 py-2 text-[11px] text-zinc-500">
          <span>↑ ↓ to move</span>
          <span>Enter to open</span>
          <span className="ml-auto">Ctrl K anywhere</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-label="Search or jump to (Ctrl+K)"
        className="inline-flex h-9 w-9 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white text-xs text-zinc-500 transition-colors hover:bg-zinc-50 cursor-pointer md:w-48 md:justify-start md:px-3 xl:w-72"
      >
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden flex-1 text-left md:inline">Search or jump to...</span>
        <kbd className="hidden rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold md:inline-flex">
          Ctrl K
        </kbd>
      </button>
      {inBrowser && createPortal(palette, document.body)}
    </>
  );
}
