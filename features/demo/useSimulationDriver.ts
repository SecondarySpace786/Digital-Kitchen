import { useEffect } from "react";
import { demoAction } from "./api";

const IDLE_MS = 12_000;

/**
 * Serverless hosting has no timers, so an open page asks for each step and the
 * server decides whether one is due. Extra tabs cannot duplicate a step.
 */
export function useSimulationDriver(enabled: boolean, runningMs: number, onStep?: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      let delay = IDLE_MS;
      try {
        const step = await demoAction<{ ran: boolean; status: string }>({ action: "tick" });
        if (step.status === "RUNNING") delay = runningMs;
        if (step.ran || step.status !== "RUNNING") onStep?.();
      } catch {
        // Offline or restarting: try again later.
      }
      if (!stopped) timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, runningMs);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [enabled, runningMs, onStep]);
}
