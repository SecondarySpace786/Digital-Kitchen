"use client";

import { useState } from "react";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { followDestination, toggleGroup, type AccordionState } from "@/lib/navigation/accordion";
import { isAccordionGroup } from "@/lib/navigation/items";

/** The one open group of the sidebar, shared by the desktop and mobile versions. */
export function useAccordion() {
  const { activeRoot } = useNavigation();
  const destination = activeRoot?.href ?? null;
  const group = activeRoot && isAccordionGroup(activeRoot.section) ? activeRoot.section : null;

  const [state, setState] = useState<AccordionState>({ destination, expandedGroup: group });
  const current = followDestination(state, destination, group);
  if (current !== state) setState(current);

  return [current.expandedGroup, (section: string) => setState((prev) => toggleGroup(prev, section))] as const;
}
