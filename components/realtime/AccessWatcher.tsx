"use client";

import { useLiveRouterRefresh } from "@/components/realtime/hooks";

/** Re-renders the workspace when someone's role, permissions or assignments change. */
export function AccessWatcher() {
  useLiveRouterRefresh(["User", "CustomRole"]);
  return null;
}
