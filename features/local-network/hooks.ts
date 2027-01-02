"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { askHub, moveOrderOnHub, HUB_AT_START, hubNow, modeOf, onPrintJobs, watchHub, type Mode } from "@/lib/local-hub/browser";
import type { PrintJob, Replies, RequestData, RequestType } from "@/lib/local-hub/protocol";
import { useToast } from "@/components/ui/ToastProvider";
import { useConnection } from "@/features/sync/hooks";

export const useHub = () => useSyncExternalStore(watchHub, hubNow, () => HUB_AT_START);

/** How this device works right now: with the cloud, through the Local Hub, or alone. */
export function useMode(): Mode {
  const { reach } = useConnection();
  return modeOf(reach, useHub().link.phase);
}

/** Asks the Hub for something once per connection, and again on demand. */
export function useHubData<T extends RequestType>(type: T, data: RequestData<T>, enabled = true) {
  const { link } = useHub();
  const ready = enabled && link.phase === "READY";
  const [state, setState] = useState<{ value: Replies[T] | null; error: string }>({ value: null, error: "" });
  const [turn, setTurn] = useState(0);
  const body = JSON.stringify(data);
  useEffect(() => {
    if (!ready) return;
    let current = true;
    askHub(type, JSON.parse(body) as RequestData<T>).then((value) => current && setState({ value, error: "" }), (error: Error) => current && setState((s) => ({ ...s, error: error.message })));
    return () => { current = false; };
  }, [type, body, ready, turn]);
  return { ...state, ready, reload: () => setTurn((t) => t + 1) };
}

/** Sends one action to the Hub and says what came of it. */
export function useHubAction() {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const act = async <T extends RequestType>(key: string, type: T, data: RequestData<T>, done?: string): Promise<Replies[T] | null> => {
    setBusy(key);
    try {
      const reply = await (type === "order.move" ? moveOrderOnHub(data as RequestData<"order.move">) as unknown as Promise<Replies[T]> : askHub(type, data));
      if (done) toast({ variant: "success", title: done });
      return reply;
    } catch (error) {
      toast({ variant: "error", title: (error as Error).message });
      return null;
    } finally {
      setBusy(null);
    }
  };
  return { act, busy };
}

export function usePrintJobs() {
  const first = useHubData("printers", {});
  const [jobs, setJobs] = useState<PrintJob[] | null>(null);
  useEffect(() => onPrintJobs(setJobs), []);
  return { ...first, jobs: jobs ?? first.value?.jobs ?? [] };
}
