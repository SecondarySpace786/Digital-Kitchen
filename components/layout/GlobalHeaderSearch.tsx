"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { UserRole } from "@prisma/client";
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
import { getVisibleNavItems } from "@/components/layout/Navigation";
import { cn } from "@/lib/utils";

const CATEGORY_META: Record<
  GlobalSearchResultItem["category"],
  { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }
> = {
  TABLE: { label: "Table", icon: QrCode, cls: "bg-amber-50 text-amber-700" },
  ORDER: { label: "Order", icon: ClipboardList, cls: "bg-sky-50 text-sky-700" },
  DELIVERY: { label: "Delivery", icon: Truck, cls: "bg-emerald-50 text-emerald-700" },
  CUSTOMER: { label: "Customer", icon: Users, cls: "bg-zinc-100 text-zinc-700" },
};

interface PaletteEntry {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  badge?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
}

interface GlobalHeaderSearchProps {
  role: UserRole;
  variant?: "restaurant" | "admin";
}

/** Command palette (Ctrl/⌘+K): jump to any page or find live records. */
export function GlobalHeaderSearch({ role, variant = "restaurant" }: GlobalHeaderSearchProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchResultItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const navItems = useMemo(() => getVisibleNavItems(role, variant), [role, variant]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "k" || e.key === "/")) {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      document.body.style.overflow = prevOverflow;
      clearTimeout(t);
    };
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !trimmed || variant === "admin") return;

    let active = true;
    const timer = setTimeout(() => {
      if (active) setLoading(true);
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { results?: GlobalSearchResultItem[] } | null) => {
          if (active && Array.isArray(data?.results)) setResults(data.results);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, open, variant]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const needle = query.trim().toLowerCase();
    const pages = navItems
      .filter(
        (item) =>
          !needle ||
          item.label.toLowerCase().includes(needle) ||
          item.keywords?.includes(needle)
      )
      .map((item) => ({
        id: `page-${item.href}`,
        group: "Go to",
        title: item.label,
        href: item.href,
        icon: item.icon,
        iconClass: "bg-zinc-100 text-zinc-600",
      }));
    const records = needle
      ? results.map((item) => {
          const meta = CATEGORY_META[item.category];
          return {
            id: `record-${item.id}`,
            group: "Live records",
            title: item.title,
            subtitle: item.subtitle,
            badge: item.badge,
            href: item.href,
            icon: meta.icon,
            iconClass: meta.cls,
          };
        })
      : [];
    return [...records, ...pages];
  }, [navItems, query, results]);

  const safeIndex = Math.min(activeIndex, Math.max(0, entries.length - 1));

  const close = () => {
    setOpen(false);
    setQuery("");
    setResults([]);
    setActiveIndex(0);
  };

  const select = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    close();
    router.push(entry.href);
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = (safeIndex + step + entries.length) % Math.max(1, entries.length);
      setActiveIndex(next);
      listRef.current
        ?.querySelector<HTMLElement>(`[data-index="${next}"]`)
        ?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      select(entries[safeIndex]);
    }
  };

  let lastGroup = "";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search and jump (Ctrl+K)"
        className="inline-flex h-9 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-2.5 text-[13px] text-zinc-500 shadow-xs transition-colors hover:border-zinc-300 hover:text-zinc-700 md:w-64 md:px-3 lg:w-72"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="hidden flex-1 text-left md:inline">Search or jump to…</span>
        <kbd className="hidden rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-sans text-[11px] font-medium text-zinc-500 md:inline-flex">
          Ctrl K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-3 pt-[12vh] sm:p-4 sm:pt-[14vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <div
            className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[2px] animate-fade-in"
            onClick={close}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl animate-pop-in">
            <div className="flex items-center gap-3 border-b border-zinc-100 px-4">
              <Search className="h-4 w-4 shrink-0 text-zinc-400" />
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls="command-palette-list"
                aria-activedescendant={entries[safeIndex]?.id}
                value={query}
                onKeyDown={onInputKeyDown}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  setActiveIndex(0);
                  if (!next.trim()) {
                    setResults([]);
                    setLoading(false);
                  }
                }}
                placeholder="Search tables, orders, guests, or pages"
                className="h-13 min-w-0 flex-1 border-0 bg-transparent text-[15px] text-zinc-900 shadow-none outline-none placeholder:text-zinc-400"
                style={{ background: "transparent", border: 0 }}
              />
              {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-400" />}
              <kbd className="rounded-md border border-zinc-200 px-1.5 py-0.5 text-[11px] text-zinc-400">
                Esc
              </kbd>
            </div>

            <div
              ref={listRef}
              id="command-palette-list"
              role="listbox"
              className="max-h-[min(60vh,420px)] overflow-y-auto p-2"
            >
              {entries.length === 0 && !loading ? (
                <p className="px-3 py-10 text-center text-sm text-zinc-500">
                  Nothing matches &ldquo;{query}&rdquo;. Try a table number, order number or guest name.
                </p>
              ) : (
                entries.map((entry, index) => {
                  const showGroup = entry.group !== lastGroup;
                  lastGroup = entry.group;
                  const Icon = entry.icon;
                  const isActive = index === safeIndex;
                  return (
                    <React.Fragment key={entry.id}>
                      {showGroup && (
                        <p className="px-3 pt-2 pb-1 text-[11px] font-medium text-zinc-400">
                          {entry.group}
                        </p>
                      )}
                      <button
                        id={entry.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        data-index={index}
                        onMouseMove={() => setActiveIndex(index)}
                        onClick={() => select(entry)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors",
                          isActive ? "bg-zinc-100" : "hover:bg-zinc-50"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                            entry.iconClass
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-zinc-900">
                            {entry.title}
                          </span>
                          {entry.subtitle && (
                            <span className="block truncate text-xs text-zinc-500">
                              {entry.subtitle}
                            </span>
                          )}
                        </span>
                        {entry.badge && (
                          <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                            {entry.badge}
                          </span>
                        )}
                        {isActive && (
                          <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        )}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>

            <div className="flex items-center gap-4 border-t border-zinc-100 bg-zinc-50/70 px-4 py-2 text-[11px] text-zinc-500">
              <span>↑ ↓ to move</span>
              <span>Enter to open</span>
              <span className="ml-auto">Ctrl K anywhere</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
