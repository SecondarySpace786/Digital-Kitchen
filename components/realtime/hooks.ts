"use client";

import {
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { RealtimeContext } from "@/components/realtime/RealtimeProvider";
import { coalesce } from "@/lib/realtime/coalesce";
import type { ConnectionStatus } from "@/lib/realtime/connection";
import type { Topic } from "@/lib/realtime/topics";

/** Groups the signals from one database transaction into a single reload. */
const BATCH_MS = 60;

function createLoadQueue(initial: () => unknown) {
  let load = initial;
  return {
    use: (next: () => unknown) => {
      load = next;
    },
    refresh: coalesce(() => load()),
  };
}

/**
 * Calls `load` whenever one of `topics` changes, and after any reconnection.
 * Returns a `refresh` that shares the same queue, for buttons and after saves.
 * `loadsItself`: the caller loads once it is listening, so an open connection needs no second load.
 */
export function useLiveData(topics: Topic[], load: () => unknown, { loadsItself = false } = {}) {
  const connection = useContext(RealtimeContext);
  const [queue] = useState(() => createLoadQueue(load));
  // `load` closes over current props and state, so the queue always gets the latest one.
  useLayoutEffect(() => queue.use(load));
  const { refresh } = queue;
  // Compared by value: a list written inline must not re-subscribe on every render.
  const watched = topics.join();

  useEffect(() => {
    if (!connection) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        refresh().catch(() => {});
      }, BATCH_MS);
    };
    const unsubscribe = connection.subscribe((signal) => {
      if (signal.type === "resync" || watched.split(",").includes(signal.topic)) reload();
    });
    // A screen opened on an existing stream may have missed changes.
    if (!loadsItself && connection.getStatus() === "connected") reload();
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [connection, watched, refresh, loadsItself]);

  return refresh;
}

/** For server-rendered screens: re-renders the route without losing client state. */
export function useLiveRouterRefresh(topics: Topic[]) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const refresh = useLiveData(topics, () => startTransition(() => router.refresh()));
  return { refresh, refreshing };
}

/** State seeded from a server prop that follows the prop when the server sends a new one. */
export function useSyncedState<T>(value: T) {
  const [state, setState] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setState(value);
  }
  return [state, setState] as const;
}

const noSubscription = () => () => {};

export function useConnectionStatus(): ConnectionStatus {
  const connection = useContext(RealtimeContext);
  return useSyncExternalStore(
    connection?.watchStatus ?? noSubscription,
    () => connection?.getStatus() ?? "disconnected",
    () => "connecting"
  );
}
