"use client";

import { useEffect, useState } from "react";
import type { GlobalSearchResultItem } from "@/app/api/search/route";

const DEBOUNCE_MS = 180;

/** Debounced record search; results always belong to the current query. */
export function useGlobalSearch(query: string, enabled: boolean) {
  const [response, setResponse] = useState<{
    query: string;
    results: GlobalSearchResultItem[];
  }>({ query: "", results: [] });
  const needle = enabled ? query.trim() : "";

  useEffect(() => {
    if (!needle) return;
    let active = true;
    const settle = (results: GlobalSearchResultItem[]) => {
      if (active) setResponse({ query: needle, results });
    };
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(needle)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { results?: GlobalSearchResultItem[] } | null) =>
          settle(data?.results ?? [])
        )
        .catch(() => settle([]));
    }, DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [needle]);

  const isCurrent = response.query === needle;
  return {
    results: needle && isCurrent ? response.results : [],
    loading: Boolean(needle) && !isCurrent,
  };
}
