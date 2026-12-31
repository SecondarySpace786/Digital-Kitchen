"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiveData } from "@/components/realtime/hooks";
import type { Topic } from "@/lib/realtime/topics";

/** A server type as it arrives in the browser: dates are text. */
export type Wire<T> = T extends Date ? string : T extends (infer U)[] ? Wire<U>[] : T extends object ? { [K in keyof T]: Wire<T[K]> } : T;

/** Talks to the staff API and throws the server's own message on failure. */
export async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(url, {
    method, cache: "no-store",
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

/** Loads a URL and keeps it current. A failed refresh keeps the last good data and reports the problem. */
export function useFetched<T>(url: string | null, topics: Topic[]) {
  const [state, setState] = useState<{ url: string; data: T | null; error: string | null }>({ url: "", data: null, error: null });
  const load = useCallback(async () => {
    if (!url) return;
    try {
      const data = await call<T>(url);
      setState({ url, data, error: null });
    } catch (error) {
      setState((current) => ({ url, data: current.url === url ? current.data : null, error: messageOf(error) }));
    }
  }, [url]);
  const refresh = useLiveData(topics, load, { loadsItself: true });
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  return { data: state.data, error: state.error, loading: !!url && state.url !== url, refresh };
}
