"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

/**
 * A choice kept in the address, so refresh, sharing and the back button work.
 * The fallback is left out of the address. Switching never reloads the page.
 */
export function useUrlParam<T extends string>(name: string, fallback: T, allowed?: readonly T[]) {
  const raw = useSearchParams().get(name) as T | null;
  const value = raw && (!allowed || allowed.includes(raw)) ? raw : fallback;

  const setValue = useCallback(
    (next: T) => {
      const url = new URL(window.location.href);
      if (next === fallback) url.searchParams.delete(name);
      else url.searchParams.set(name, next);
      if (url.href !== window.location.href) window.history.pushState(null, "", url);
    },
    [name, fallback]
  );
  return [value, setValue] as const;
}
