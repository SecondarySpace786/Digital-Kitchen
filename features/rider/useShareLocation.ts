"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "@/features/complaints/request";
import { hereProblem, whyNoLocation, type HereProblem } from "@/features/delivery/map/useHere";
import type { Point } from "@/lib/delivery/geo";

type Fix = Point & { accuracy: number | null; heading: number | null; speed: number | null; at: string };
export type ShareState = "OFF" | "ASKING" | "LIVE" | "WAITING" | "NO_NETWORK" | HereProblem;

/** No reading for this many turns means the signal is gone. */
const SILENT_TURNS = 4;

/**
 * Sends this phone's position while the rider is on duty. The browser only does this while the
 * page is open, so the screen is kept awake where the phone allows it.
 */
export function useShareLocation({ everySeconds, resume, onStopped }: { everySeconds: number; resume: boolean; onStopped: (why: string) => void }) {
  const [on, setOn] = useState(false);
  const [state, setState] = useState<ShareState>("OFF");
  const [spot, setSpot] = useState<Fix | null>(null);
  const newest = useRef<Fix | null>(null);
  const stopped = useRef(onStopped);
  useEffect(() => { stopped.current = onStopped; });

  const start = useCallback(() => {
    const blocked = whyNoLocation();
    if (blocked) return setState(blocked);
    setState("ASKING");
    setOn(true);
  }, []);
  const stop = useCallback(() => {
    setOn(false);
    setState("OFF");
    void call("/api/rider", "POST", { action: "stopSharing" }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!resume || on) return;
    // After a reload, sharing goes on only where the rider already allowed it.
    let current = true;
    void navigator.permissions?.query({ name: "geolocation" }).then((p) => current && p.state === "granted" && start(), () => {});
    return () => { current = false; };
  }, [resume, on, start]);

  useEffect(() => {
    if (!on) return;
    let sending = false;
    let quiet = 0;
    let sentAt = "";
    const send = async () => {
      const fix = newest.current;
      if (!fix || fix.at === sentAt) {
        quiet += 1;
        if (quiet === SILENT_TURNS) setState((now) => (now === "LIVE" ? "WAITING" : now));
        return;
      }
      if (sending) return;
      if (!navigator.onLine) return setState("NO_NETWORK");
      sending = true;
      try {
        const answer = await fetch("/api/rider/position", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fix) });
        if (answer.ok) { sentAt = fix.at; quiet = 0; setState("LIVE"); }
        else if ([401, 403, 409].includes(answer.status)) {
          const body = await answer.json().catch(() => null);
          setOn(false);
          setState("OFF");
          stopped.current(body?.error?.message ?? "Sharing your location has stopped.");
        }
      } catch { setState("NO_NETWORK"); }
      sending = false;
    };
    const watch = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
      const first = !newest.current;
      const valid = (n: number | null) => (n === null || Number.isNaN(n) ? null : n);
      newest.current = { lat: coords.latitude, lng: coords.longitude, accuracy: valid(coords.accuracy), heading: valid(coords.heading), speed: valid(coords.speed), at: new Date(timestamp).toISOString() };
      setSpot(newest.current);
      if (first) void send();
    }, (error) => {
      setState(hereProblem(error));
      if (error.code === 1) { setOn(false); void call("/api/rider", "POST", { action: "stopSharing" }).catch(() => {}); }
    }, { enableHighAccuracy: true, timeout: 30_000, maximumAge: 5_000 });
    const timer = setInterval(() => void send(), everySeconds * 1000);
    const back = () => void send();
    window.addEventListener("online", back);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      window.removeEventListener("online", back);
      newest.current = null;
    };
  }, [on, everySeconds]);

  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      void navigator.wakeLock.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {});
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, [on]);

  return { on, state, spot, start, stop };
}
