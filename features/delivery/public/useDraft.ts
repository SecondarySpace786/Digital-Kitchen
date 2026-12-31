"use client";

import { useCallback, useRef, useState } from "react";

/** Typed-in data that survives a reload of this tab, and is gone when the tab closes. */
export function useDraft<T extends object>(key: string, blank: T) {
  const [value, setValue] = useState<T>(() => {
    try { return { ...blank, ...JSON.parse(window.sessionStorage.getItem(key) ?? "{}") }; } catch { return blank; }
  });
  const latest = useRef(value);
  // Stored at once: a form that closes right after a change is never drawn again.
  const update = useCallback((next: T | ((now: T) => T)) => {
    latest.current = typeof next === "function" ? (next as (now: T) => T)(latest.current) : next;
    try { window.sessionStorage.setItem(key, JSON.stringify(latest.current)); } catch { /* Kept in memory only. */ }
    setValue(latest.current);
  }, [key]);
  return [value, update, update] as const;
}
