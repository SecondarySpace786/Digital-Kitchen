"use client";

import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_PREFERENCES } from "@/lib/motion/preferences";
import { applyPreferences, readPreferences, subscribePreferences } from "./motionStore";

export function useMotionPreferences() {
  return useSyncExternalStore(subscribePreferences, readPreferences, () => DEFAULT_PREFERENCES);
}

/** Keeps the document in step with saved preferences and the system setting. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    applyPreferences();
    return subscribePreferences(applyPreferences);
  }, []);
  return children;
}
