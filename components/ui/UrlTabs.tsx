"use client";

import React, { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { SlidingTabs } from "@/components/motion/SlidingTabs";
import { cn } from "@/lib/utils";

/** Reads and changes the address without loading the page again. Every change is a step the back button can undo. */
export function useUrlState() {
  const path = usePathname();
  const params = useSearchParams();
  const go = (change: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    window.history.pushState(null, "", next.size ? `${path}?${next}` : path);
  };
  return { params, go };
}

export function UrlTabs<T extends string>({ label, tabs, current, onOpen }: { label: string; tabs: readonly (readonly [T, string])[]; current: T; onOpen: (tab: T) => void }) {
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const show = () => {
      const tab = active.current, row = tab?.parentElement;
      if (tab && row) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
    };
    show();
    window.addEventListener("resize", show);
    return () => window.removeEventListener("resize", show);
  }, [current]);
  return (
    <SlidingTabs role="tablist" aria-label={label} indicatorClassName="rounded-xl bg-zinc-900" className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1">
      {tabs.map(([id, text]) => (
        <button key={id} ref={current === id ? active : undefined} type="button" role="tab" aria-selected={current === id} onClick={() => current !== id && onOpen(id)}
          className={cn("relative z-10 min-h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-colors", current === id ? "bg-zinc-900 text-white group-data-[sliding]/tabs:bg-transparent" : "text-zinc-600 hover:text-zinc-900")}>
          {text}
        </button>
      ))}
    </SlidingTabs>
  );
}
