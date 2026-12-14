"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ClipboardList,
  Loader2,
  QrCode,
  Search,
  Truck,
  Users,
  X,
} from "lucide-react";
import type { GlobalSearchResultItem } from "@/app/api/search/route";
import { cn } from "@/lib/utils";

const CATEGORY_META: Record<
  GlobalSearchResultItem["category"],
  { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }
> = {
  TABLE: {
    label: "Table",
    icon: QrCode,
    cls: "bg-amber-100 text-amber-800",
  },
  ORDER: {
    label: "Order",
    icon: ClipboardList,
    cls: "bg-sky-100 text-sky-800",
  },
  DELIVERY: {
    label: "Delivery",
    icon: Truck,
    cls: "bg-emerald-100 text-emerald-800",
  },
  CUSTOMER: {
    label: "Customer",
    icon: Users,
    cls: "bg-zinc-200 text-zinc-800",
  },
};

export function GlobalHeaderSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchResultItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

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
    const t = setTimeout(() => inputRef.current?.focus(), 40);
    return () => {
      document.body.style.overflow = prevOverflow;
      clearTimeout(t);
    };
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !trimmed) {
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      if (active) setLoading(true);
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { results?: GlobalSearchResultItem[] } | null) => {
          if (active && Array.isArray(data?.results)) {
            setResults(data.results);
          }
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
  }, [query, open]);

  const handleSelect = (item: GlobalSearchResultItem) => {
    setOpen(false);
    setQuery("");
    router.push(item.href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Global Search (Ctrl+K or Ctrl+/)"
        title="Search tables, orders, deliveries, customers (Ctrl+K / Ctrl+/)"
        className="inline-flex h-9 items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 sm:px-3 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
      >
        <Search className="h-3.5 w-3.5 text-amber-600 shrink-0" />
        <span className="hidden md:inline text-zinc-500">
          Search table...
        </span>
        <kbd className="hidden lg:inline-flex items-center rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-500">
          Ctrl+K
        </kbd>
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-white/45 p-4 backdrop-blur-md dark:bg-zinc-900/45"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-center gap-2.5 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <Search className="h-4 w-4 text-amber-600 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  if (!next.trim()) {
                    setResults([]);
                    setLoading(false);
                  }
                }}
                placeholder="Search table..."
                className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
              />
              {loading && (
                <Loader2 className="h-4 w-4 animate-spin text-zinc-400 shrink-0" />
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close search"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {!query.trim() ? (
                <p className="px-3 py-6 text-center text-xs text-zinc-500">
                  Type to search across <strong>Tables</strong>,{" "}
                  <strong>Table Orders</strong>, <strong>Delivery Orders</strong>,
                  and <strong>Customers</strong>. Shortcuts:{" "}
                  <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono">
                    Ctrl+K
                  </code>{" "}
                  or{" "}
                  <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono">
                    Ctrl+/
                  </code>
                  .
                </p>
              ) : !loading && results.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-zinc-500">
                  No matching tables, orders, deliveries, or customers found for{" "}
                  <strong>&ldquo;{query}&rdquo;</strong>.
                </p>
              ) : (
                <div className="space-y-1">
                  {results.map((item) => {
                    const meta = CATEGORY_META[item.category];
                    const Icon = meta.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-zinc-50 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                              meta.cls
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-zinc-900">
                              {item.title}
                            </p>
                            <p className="truncate text-[11px] text-zinc-500">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                          {item.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
