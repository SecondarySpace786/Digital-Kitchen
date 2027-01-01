"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { connectionAtStart, connectionNow, isReachable, watchConnection } from "@/lib/offline/connection";
import { onQueueChange, readSales } from "@/lib/offline/queue";
import type { LocalSale } from "@/lib/offline/records";
import { syncNow, watchSync, type SyncState } from "@/lib/offline/sync";

const IDLE: SyncState = { running: false, pause: null, lastSyncAt: null };

export function useConnection() {
  const connection = useSyncExternalStore(watchConnection, connectionNow, connectionAtStart);
  return { ...connection, reachable: isReachable(connection.reach) };
}

export const useSyncState = () => useSyncExternalStore(watchSync, syncNow, () => IDLE);

export interface QueueView { loaded: boolean; sales: LocalSale[]; unreadable: number; error: string }

/** The sales on this device. A storage fault is shown, never mistaken for an empty queue. */
export function useQueue(): QueueView & { reload: () => Promise<void> } {
  const [view, setView] = useState<QueueView>({ loaded: false, sales: [], unreadable: 0, error: "" });
  const reload = useCallback(
    () => readSales().then((found) => setView({ loaded: true, error: "", ...found }), (error: Error) => setView((current) => ({ ...current, loaded: true, error: error.message }))),
    [],
  );
  useEffect(() => {
    const stop = onQueueChange(() => void reload());
    void Promise.resolve().then(reload);
    return stop;
  }, [reload]);
  return { ...view, reload };
}
