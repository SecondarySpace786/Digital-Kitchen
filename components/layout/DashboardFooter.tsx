"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Moon, Search, Sun, Utensils } from "lucide-react";
import type { GlobalSearchResultItem } from "@/app/api/search/route";
import { useTheme } from "@/components/providers/ThemeProvider";
import { cn } from "@/lib/utils";

const FOOTER_LINKS = [
  { label: "Live Floor Map", href: "/dashboard/floor-map" },
  { label: "Orders", href: "/dashboard/orders" },
  { label: "Delivery", href: "/dashboard/delivery" },
  { label: "Tables & QR Codes", href: "/dashboard/tables" },
  { label: "Menu & Combos", href: "/dashboard/menu" },
  { label: "Kitchen Display", href: "/dashboard/kitchen" },
];

export function DashboardFooter({
  restaurantName,
  restaurantSlug,
}: {
  restaurantName: string | null;
  restaurantSlug: string | null;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchResultItem[]>([]);
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;
    let active = true;
    const timer = setTimeout(() => {
      if (active) setLoading(true);
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { results?: GlobalSearchResultItem[] } | null) => {
          if (active && Array.isArray(data?.results)) {
            setResults(data.results);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <footer className="mt-auto border-t border-zinc-200/80 bg-white/90 px-4 py-6 backdrop-blur-md sm:px-6 lg:px-8 dark:border-zinc-800 dark:bg-zinc-950/90">
      <div className="mx-auto flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Restaurant Branding */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shadow-xs dark:bg-amber-500 dark:text-zinc-950">
            <Utensils className="h-4.5 w-4.5" />
          </div>
          <div>
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {restaurantName || "TableOS Restaurant"}
            </p>
            <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
              {restaurantSlug ? `/r/${restaurantSlug}` : "Smart Restaurant OS"}
            </p>
          </div>
        </div>

        {/* Center: Module Navigation Links */}
        <nav
          aria-label="Footer workspace navigation"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
        >
          {FOOTER_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* Right: Search + Stylish Light/Dark Toggle */}
        <div className="flex flex-wrap items-center gap-3">
          <div ref={containerRef} className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onFocus={() => setFocused(true)}
              onChange={(e) => {
                const next = e.target.value;
                setQuery(next);
                if (!next.trim()) {
                  setResults([]);
                  setLoading(false);
                }
              }}
              placeholder="Search table..."
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-8 pr-8 text-xs text-zinc-900 outline-none focus:border-amber-500 focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
            {loading && (
              <Loader2 className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-zinc-400" />
            )}

            {focused && query.trim() && (
              <div className="absolute bottom-11 right-0 z-40 w-72 max-h-60 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
                {results.length === 0 && !loading ? (
                  <p className="px-3 py-2 text-[11px] text-zinc-500">
                    No results found.
                  </p>
                ) : (
                  results.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setFocused(false);
                        setQuery("");
                        router.push(item.href);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.title}
                        </p>
                        <p className="truncate text-[10px] text-zinc-500">
                          {item.subtitle}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {item.category}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Stylish Theme Switcher */}
          <div
            role="group"
            aria-label="Theme switcher"
            className="inline-flex h-9 items-center rounded-xl border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <button
              type="button"
              onClick={() => setTheme("light")}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-all cursor-pointer",
                resolvedTheme === "light"
                  ? "bg-white text-zinc-900 shadow-2xs"
                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
              )}
            >
              <Sun className="h-3.5 w-3.5 text-amber-500" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-all cursor-pointer",
                resolvedTheme === "dark"
                  ? "bg-zinc-800 text-amber-400 shadow-2xs"
                  : "text-zinc-500 hover:text-zinc-800"
              )}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
