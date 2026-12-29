"use client";

import React, { createElement, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { navIcon } from "@/components/layout/nav-icons";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { settingsHref, SETTINGS_HREF, type NavEntry } from "@/lib/navigation/items";
import { searchItems } from "@/lib/navigation/search";
import { SETTINGS_INDEX } from "@/lib/navigation/settings-index";
import { cn } from "@/lib/utils";
import { SettingsSectionContext } from "./SettingsBlock";

export interface SettingsPanel {
  id: string;
  /** Categories that show this panel. */
  sections: string[];
  /** Sub-page inside the category; none means its first page. */
  view?: string;
  content: React.ReactNode;
}

/** Addresses used before settings had categories. */
const OLD_ANCHORS: Record<string, string> = { "#security": "security", "#demo-testing": "demo" };

const FOCUS = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500";
const param = (href: string, name: string) => new URLSearchParams(href.split("?")[1]).get(name) ?? "";
const open = (href: string) => window.history.pushState(null, "", href);

function Choice({ item, label, current, onOpen }: { item?: NavEntry; label: string; current: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-current={current ? "page" : undefined}
      className={cn("inline-flex h-10 shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-xl px-3 text-left text-xs font-semibold transition-colors", FOCUS,
        current ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900")}>
      {item && createElement(navIcon(item.icon), { className: cn("h-4 w-4 shrink-0", current ? "text-amber-400" : "text-zinc-500") })}
      {label}
    </button>
  );
}

export function SettingsWorkspace({ panels }: { panels: SettingsPanel[] }) {
  const { items } = useNavigation();
  const params = useSearchParams();
  const [query, setQuery] = useState("");
  const list = useRef<HTMLElement>(null);

  const categories = items.filter((item) => item.parent === SETTINGS_HREF);
  const wanted = params.get("section");
  const category = categories.find((item) => param(item.href, "section") === wanted) ?? categories[0];
  const section = param(category.href, "section");
  const views = items.filter((item) => item.parent === category.href);
  const view = views.some((item) => param(item.href, "view") === params.get("view")) ? params.get("view")! : "";

  const isShown = (panel: SettingsPanel) => panel.sections.includes(section) && (panel.view ?? "") === view;
  // Panels load on first use and then stay, so edits and data survive switching.
  const [loaded, setLoaded] = useState<string[]>([]);
  const missing = panels.filter((panel) => isShown(panel) && !loaded.includes(panel.id)).map((panel) => panel.id);
  if (missing.length) setLoaded([...loaded, ...missing]);

  useEffect(() => {
    const moved = OLD_ANCHORS[window.location.hash];
    if (moved) window.history.replaceState(null, "", settingsHref(moved));
  }, []);
  useEffect(() => {
    const bar = list.current;
    const current = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar && current) bar.scrollLeft = current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2;
  }, [section]);

  const reachable = SETTINGS_INDEX.filter(({ section: s, view: v }) =>
    items.some((item) => item.href === (v ? `${settingsHref(s)}&view=${v}` : settingsHref(s))));
  const found = query.trim() ? searchItems(reachable, query) : [];

  return (
    <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto [scrollbar-width:thin]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            aria-label="Search settings" placeholder="Search settings…"
            className="h-10 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-9 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500/40" />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className={cn("absolute right-1 top-1 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700", FOCUS)}>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
        {query.trim() ? (
          <ul aria-label="Matching settings" className="space-y-1 rounded-2xl border border-zinc-200 bg-white p-1.5">
            {found.length === 0 && <li className="px-3 py-4 text-center text-xs text-zinc-500">No setting matches “{query}”.</li>}
            {found.map((entry) => (
              <li key={entry.label}>
                <button type="button" className={cn("w-full cursor-pointer rounded-xl px-3 py-2 text-left text-xs font-semibold text-zinc-800 hover:bg-zinc-100", FOCUS)}
                  onClick={() => { open(entry.view ? `${settingsHref(entry.section)}&view=${entry.view}` : settingsHref(entry.section)); setQuery(""); }}>
                  {entry.label}
                  <span className="block font-normal text-zinc-500">{categories.find((item) => item.href === settingsHref(entry.section))?.label}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <nav ref={list} aria-label="Settings categories" className="relative flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1.5 [scrollbar-width:none] lg:flex-col">
            {categories.map((item) => <Choice key={item.href} item={item} label={item.label} current={item === category} onOpen={() => open(item.href)} />)}
          </nav>
        )}
      </div>

      <div className="min-w-0 space-y-6">
        {views.length > 0 && (
          <nav aria-label={`${category.label} sections`} className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1">
            <Choice label="AI Features" current={!view} onOpen={() => open(category.href)} />
            {views.map((item) => <Choice key={item.href} label={item.label} current={param(item.href, "view") === view} onOpen={() => open(item.href)} />)}
          </nav>
        )}
        <SettingsSectionContext value={section}>
          {panels.filter((panel) => loaded.includes(panel.id) || missing.includes(panel.id)).map((panel) => (
            // The browser cannot point at a missing required field inside a hidden block, so open it first.
            <div key={panel.id} hidden={!isShown(panel)} onInvalidCapture={() => panel.sections.includes("general") && section !== "general" && open(settingsHref("general"))}>
              {panel.content}
            </div>
          ))}
        </SettingsSectionContext>
      </div>
    </div>
  );
}
