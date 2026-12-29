"use client";

import React, { createContext, useContext } from "react";

/** The open settings category. Null shows everything, for pages without categories. */
export const SettingsSectionContext = createContext<string | null>(null);

/** Part of a form that belongs to one category. Hidden parts keep what was typed in them. */
export function SettingsBlock({ in: section, ...props }: React.HTMLAttributes<HTMLElement> & { in: string }) {
  const open = useContext(SettingsSectionContext);
  return <section {...props} hidden={open !== null && open !== section} />;
}
