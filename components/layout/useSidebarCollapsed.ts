"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { SIDEBAR_COOKIE } from "@/lib/navigation/sidebar-cookie";

const STORAGE_KEY = SIDEBAR_COOKIE;
const CHANGE_EVENT = "tableos-sidebar-change";
const YEAR = 31_536_000;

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

/** The server reads this cookie, so the first paint already has the right width. */
const writeCookie = (collapsed: boolean) => {
  document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? "1" : "0"}; path=/; max-age=${YEAR}; samesite=lax`;
};

/** Sidebar collapse state that survives page refreshes. */
export function useSidebarCollapsed(onServer = false) {
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => onServer);

  useEffect(() => writeCookie(collapsed), [collapsed]);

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
