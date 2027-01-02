"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import type { HubOverview } from "@/services/local-hub/overview.service";
import { useHub, useHubAction, useHubData } from "../hooks";

const LOOK_AGAIN_MS = 20_000;
export const URL = "/api/local-network";

/** What the cloud knows, and what the Hub says itself when this browser is connected to it as a manager. */
export function useLocalNetwork() {
  const { toast } = useToast();
  const hub = useHub();
  const action = useHubAction();
  const { data, error, refresh } = useFetched<HubOverview | { ready: false }>(URL, ["LocalHub", "LocalHubDevice", "LocalHubOperation"]);
  const live = hub.link.phase === "READY" && hub.link.self?.supervisor === true;
  const status = useHubData("status", {}, live);
  const devices = useHubData("devices", {}, live);
  const [busy, setBusy] = useState(false);

  const { reload: reloadStatus } = status;
  const { reload: reloadDevices } = devices;
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (live) { reloadStatus(); reloadDevices(); }
      void refresh();
    }, LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = async () => { if (live) { reloadStatus(); reloadDevices(); } await refresh(); };
  /** One change that the cloud makes. */
  const change = async <T = { ok: true }>(body: object, done?: string): Promise<T | null> => {
    setBusy(true);
    try {
      const reply = await call<T>(URL, "POST", body);
      if (done) toast({ variant: "success", title: done });
      await refresh();
      return reply;
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
      return null;
    } finally {
      setBusy(false);
    }
  };
  return {
    overview: data?.ready ? data : null, notReady: data?.ready === false, error, reload, change, busy, hub, live,
    status: live ? status.value : null, hubDevices: live ? devices.value : null, act: action.act, acting: action.busy,
  };
}
export type Network = ReturnType<typeof useLocalNetwork> & { overview: HubOverview };
