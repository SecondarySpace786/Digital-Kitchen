"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LOAD_TIMEOUT_MS } from "@/lib/realtime/load";
import { useLiveData } from "@/components/realtime/hooks";
import { useToast } from "@/components/ui/ToastProvider";
import { requestJson } from "@/features/staff/request";
import type { Topic } from "@/lib/realtime/topics";

const TOPICS: Topic[] = [
  "Ingredient", "IngredientBatch", "StockMovement", "StockAdjustment", "InventoryCategory", "StorageLocation",
  "Recipe", "Supplier", "PurchaseOrder", "SupplierPayment", "Wastage", "Stocktake", "InventorySettings", "MenuItem",
];

const INVENTORY = { base: "/api/inventory", topics: TOPICS };

/** Loads one resource, keeps it live and sends changes back to it. */
export function useResource<T>(name: string, query = "", { base, topics } = INVENTORY) {
  const { toast } = useToast();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  const asked = useRef(query);
  useLayoutEffect(() => { asked.current = query; }, [query]);
  const load = useCallback(async () => {
    const res = await fetch(`${base}/${name}${query ? `?${query}` : ""}`, { cache: "no-store", signal: AbortSignal.timeout(LOAD_TIMEOUT_MS * 2) })
      .catch((failure) => { setUnreachable(true); throw failure; });
    setUnreachable(false);
    const body = await res.json().catch(() => null);
    if (asked.current !== query) return;
    if (!res.ok) return setError(body?.error?.message ?? "Could not load this page.");
    setError(null);
    setData(body);
  }, [base, name, query]);

  const refresh = useLiveData(topics, load);
  useEffect(() => {
    void refresh().catch(() => setError("Could not reach the server."));
  }, [refresh, load]);

  const run = useCallback(
    async (action: string, input: unknown, done = "Saved", resource = name) => {
      try {
        const reply = await requestJson<{ pending?: boolean }>(`${base}/${resource}`, "POST", { action, data: input });
        toast({ variant: "success", title: reply?.pending ? "Sent for approval" : done });
        await refresh();
        return true;
      } catch (failure) {
        toast({ variant: "error", title: (failure as Error).message });
        return false;
      }
    },
    [base, name, refresh, toast]
  );

  /** Why the data on the screen may be old, or null. */
  const stale = data ? error ?? (unreachable ? "The server could not be reached." : null) : null;
  return { data, error, stale, refresh, run };
}
