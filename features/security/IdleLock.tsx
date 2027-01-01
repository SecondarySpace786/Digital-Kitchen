"use client";

import { useEffect } from "react";
import { signOutHere } from "@/lib/offline/sign-out";

const ACTIVITY = ["pointerdown", "keydown", "scroll", "touchstart", "pointermove"] as const;
const KEY = "tableos_last_activity";

/** Signs out after a quiet period. Activity in any tab of this browser counts. */
export function IdleLock({ minutes }: { minutes: number }) {
  useEffect(() => {
    if (minutes <= 0) return;
    const touch = () => window.localStorage.setItem(KEY, String(Date.now()));
    touch();
    ACTIVITY.forEach((name) => window.addEventListener(name, touch, { passive: true, capture: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - Number(window.localStorage.getItem(KEY)) > minutes * 60_000) {
        window.clearInterval(timer);
        void signOutHere();
      }
    }, 10_000);
    return () => {
      window.clearInterval(timer);
      ACTIVITY.forEach((name) => window.removeEventListener(name, touch, { capture: true }));
    };
  }, [minutes]);
  return null;
}
