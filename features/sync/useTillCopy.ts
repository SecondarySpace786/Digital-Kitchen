"use client";

import { useEffect, useState } from "react";
import { startAppWorker } from "@/lib/offline/app-update";
import { checkConnection } from "@/lib/offline/connection";
import { startSync } from "@/lib/offline/sync";
import { keepHub } from "@/lib/local-hub/browser";
import { followSales } from "@/lib/local-hub/sales";
import { readTill, type TillCopy } from "@/lib/offline/till";

/** What the offline pages know: the copy of the till, and whoever used it last. */
export function useTillCopy() {
  const [state, setState] = useState<{ loaded: boolean; till: TillCopy | null }>({ loaded: false, till: null });
  useEffect(() => {
    startAppWorker();
    void checkConnection();
    void readTill().then((till) => setState({ loaded: true, till }), () => setState({ loaded: true, till: null }));
  }, []);
  const scope = state.till?.scope;
  useEffect(() => (scope ? startSync(scope) : undefined), [scope]);
  useEffect(() => { const stops = [keepHub(false), followSales()]; return () => stops.forEach((stop) => stop()); }, []);
  return state;
}
