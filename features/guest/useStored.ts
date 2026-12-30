import { useCallback, useMemo, useSyncExternalStore } from "react";

/** Used when the browser refuses storage, as some private windows do. */
const memory = new Map<string, string>();
const watchers = new Set<() => void>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string) {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The copy in memory still serves this page.
  }
  watchers.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  watchers.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    watchers.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

function parse<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** State that survives a page refresh. `fallback` must keep the same identity between renders. */
export function useStored<T>(key: string, fallback: T) {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const value = useMemo(() => parse(raw, fallback), [raw, fallback]);
  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      const current = parse(read(key), fallback);
      write(key, JSON.stringify(typeof next === "function" ? (next as (current: T) => T)(current) : next));
    },
    [key, fallback],
  );
  return [value, update] as const;
}
