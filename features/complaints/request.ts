"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LOAD_TIMEOUT_MS } from "@/lib/realtime/load";
import { useLiveData } from "@/components/realtime/hooks";
import { fetchOnce } from "@/lib/request-key";
import type { Topic } from "@/lib/realtime/topics";

/** A server type as it arrives in the browser: dates are text. */
export type Wire<T> = T extends Date ? string : T extends (infer U)[] ? Wire<U>[] : T extends object ? { [K in keyof T]: Wire<T[K]> } : T;

/** Talks to the staff API and throws the server's own message on failure. */
export async function call<T>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const form = body instanceof FormData;
  const response = method === "POST" && body !== undefined && !form
    ? await fetchOnce(url, { method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    : await fetch(url, {
        method, cache: "no-store", signal,
        headers: body === undefined || form ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const details = data?.error?.details;
    const first = details && typeof details === "object" ? Object.values(details).flat()[0] : null;
    throw new Error((typeof first === "string" && first) || data?.error?.message || "That did not work. Try again.");
  }
  return data as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "That did not work. Try again.");

const TYPING_PAUSE_MS = 250;

/** Loads a URL and keeps it current. A failed refresh keeps the last good data and reports the problem. */
export function useFetched<T>(url: string | null, topics: Topic[]) {
  const [state, setState] = useState<{ url: string; data: T | null; error: string | null }>({ url: "", data: null, error: null });
  const asked = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    if (!url) return;
    // Only the newest question may answer.
    asked.current?.abort();
    const mine = (asked.current = new AbortController());
    const slow = setTimeout(() => mine.abort(new Error("The server took too long. Try again.")), LOAD_TIMEOUT_MS * 2);
    try {
      const data = await call<T>(url, "GET", undefined, mine.signal);
      if (asked.current === mine) setState({ url, data, error: null });
    } catch (error) {
      if (asked.current !== mine) return;
      setState((current) => ({ url, data: current.url === url ? current.data : null, error: messageOf(error) }));
    } finally {
      clearTimeout(slow);
    }
  }, [url]);
  const refresh = useLiveData(topics, load, { loadsItself: true });
  const opened = useRef(false);
  useEffect(() => {
    // Typing changes the address with every letter, so later changes wait for a short pause.
    const timer = setTimeout(load, opened.current ? TYPING_PAUSE_MS : 0);
    opened.current = true;
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => () => asked.current?.abort(), []);
  return { data: state.data, error: state.error, loading: !!url && state.url !== url, refresh };
}
