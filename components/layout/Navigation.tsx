"use client";

import React from "react";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { MAIN_GROUPS, NAV_SECTION_LABELS, type NavSection } from "@/lib/navigation/items";
import { FavouritesList } from "./FavouritesList";
import { HEADING, NavGroup } from "./NavGroup";
import { NavRow } from "./NavRow";

export interface AccordionProps {
  expandedGroup: string | null;
  onToggleGroup: (section: NavSection) => void;
  onNavigate?: () => void;
}

/** The scrolling part of the full-width sidebar. */
export function Navigation({ expandedGroup, onToggleGroup, onNavigate }: AccordionProps) {
  const { links, activeRoot, favourites, variant } = useNavigation();
  const first = variant === "admin" ? "platform" : "quick";
  const pinnedRows = links.filter((link) => link.section === first);
  const groupStart = pinnedRows.length + favourites.length;

  return (
    <nav aria-label="Primary navigation" className="space-y-4">
      <div role="group" aria-label={NAV_SECTION_LABELS[first]}>
        <p className={`nav-enter truncate px-3 pb-1 ${HEADING}`}>{NAV_SECTION_LABELS[first]}</p>
        <div className="space-y-1">
          {pinnedRows.map((link, index) => (
            <NavRow key={link.href} item={link} order={index} isActive={link === activeRoot} pinnable={first === "quick"} onNavigate={onNavigate} />
          ))}
        </div>
      </div>

      <FavouritesList order={pinnedRows.length} onNavigate={onNavigate} />

      {variant === "restaurant" && (
        <div>
          {MAIN_GROUPS.map((section, index) => {
            const items = links.filter((link) => link.section === section);
            return items.length > 0 && (
              <NavGroup key={section} section={section} links={items} order={groupStart + index}
                open={expandedGroup === section} onToggle={() => onToggleGroup(section)} onNavigate={onNavigate} />
            );
          })}
        </div>
      )}
    </nav>
  );
}
