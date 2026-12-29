"use client";

import React, { useId } from "react";
import { ChevronDown } from "lucide-react";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { sumBadges } from "@/lib/navigation/badges";
import { NAV_SECTION_LABELS, type NavEntry, type NavSection } from "@/lib/navigation/items";
import { cn } from "@/lib/utils";
import { FOCUS_RING, NavBadge, NavRow } from "./NavRow";

export const HEADING = "text-[11px] font-semibold text-zinc-500 dark:text-zinc-400";

/** A heading that opens its links. The links stay mounted, so both directions can animate. */
export function NavGroup({ section, links, open, order, onToggle, onNavigate }: {
  section: NavSection;
  links: NavEntry[];
  open: boolean;
  order: number;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const { activeRoot, badges } = useNavigation();
  const bodyId = useId();
  return (
    <div role="group" aria-label={NAV_SECTION_LABELS[section]} data-nav-group={section}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
        style={{ "--i": order } as React.CSSProperties}
        className={cn(
          "nav-enter flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-3 hover:text-zinc-900 dark:hover:text-zinc-100",
          HEADING, FOCUS_RING
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">{NAV_SECTION_LABELS[section]}</span>
        {!open && <NavBadge count={sumBadges(badges, links.map((link) => link.href))} />}
        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
      </button>
      {/* The negative margin keeps the orange bar inside the area that clips the animation. */}
      <div id={bodyId} data-group-open={open} inert={!open} className="nav-accordion -mx-3 grid">
        <div className="min-h-0 overflow-hidden px-3">
          <div className="space-y-1 pb-2">
            {links.map((link, index) => (
              <NavRow key={link.href} item={link} order={index} inGroup isActive={link === activeRoot} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
