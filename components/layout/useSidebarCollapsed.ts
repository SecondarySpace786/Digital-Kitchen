"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "tableos_sidebar_collapsed";
const CHANGE_EVENT = "tableos-sidebar-change";

function subscribe(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

// Keeps the toggle working when the browser blocks storage.
let fallback = false;

function readCollapsed() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return fallback;
  }
}

/** Sidebar collapse state that survives page refreshes. */
export function useSidebarCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);

  const toggle = useCallback(() => {
    fallback = !readCollapsed();
    try {
      window.localStorage.setItem(STORAGE_KEY, fallback ? "1" : "0");
    } catch {
      // Storage is unavailable; the in-memory value still applies.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return [collapsed, toggle] as const;
}
