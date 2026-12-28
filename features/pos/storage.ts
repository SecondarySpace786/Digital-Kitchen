import { useState, useSyncExternalStore } from "react";

const never = () => () => {};

/** False on the server and during hydration, so browser-only state can be read while rendering afterwards. */
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);

export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A full or blocked storage only costs draft recovery.
  }
}

/** State that survives a refresh of this terminal. */
export function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => readStored(key, fallback));
  const update = (next: T | ((current: T) => T)) =>
    setValue((current) => {
      const result = typeof next === "function" ? (next as (current: T) => T)(current) : next;
      writeStored(key, result);
      return result;
    });
  return [value, update] as const;
}

export const DISPLAY_KEY = "tableos_pos_customer_display";
