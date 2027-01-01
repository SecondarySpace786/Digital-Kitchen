"use client";

import { useEffect, useState } from "react";
import { startAppWorker } from "@/lib/offline/app-update";
import { checkConnection } from "@/lib/offline/connection";
import { startSync } from "@/lib/offline/sync";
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
  return state;
}
