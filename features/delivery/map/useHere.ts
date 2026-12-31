"use client";

import { useState } from "react";
import type { Point } from "@/lib/delivery/geo";

export type HereProblem = "UNSUPPORTED" | "INSECURE" | "DENIED" | "UNAVAILABLE" | "TIMEOUT";

export const HERE_TEXT: Record<HereProblem, string> = {
  UNSUPPORTED: "This browser cannot share a location.",
  INSECURE: "Location only works on a secure (https) address.",
  DENIED: "Location is blocked for this site. Allow it in the browser settings, or place the pin yourself.",
  UNAVAILABLE: "The location could not be found. Check that location is on.",
  TIMEOUT: "Finding the location took too long. Try again outdoors or near a window.",
};

export const hereProblem = (error: GeolocationPositionError): HereProblem => (error.code === 1 ? "DENIED" : error.code === 3 ? "TIMEOUT" : "UNAVAILABLE");

export function whyNoLocation(): HereProblem | null {
  if (!window.isSecureContext) return "INSECURE";
  return "geolocation" in navigator ? null : "UNSUPPORTED";
}

/** Asks for the position once, only after the person pressed a button. */
export function useHere() {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<HereProblem | null>(null);
  const find = () => new Promise<(Point & { accuracy: number }) | null>((resolve) => {
    const blocked = whyNoLocation();
    setCode(blocked);
    if (blocked) return resolve(null);
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setBusy(false); resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }); },
      (error) => { setBusy(false); setCode(hereProblem(error)); resolve(null); },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 },
    );
  });
  return { busy, find, code, problem: code && HERE_TEXT[code] };
}
