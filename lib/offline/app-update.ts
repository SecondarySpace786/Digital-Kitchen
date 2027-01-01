import { syncNow } from "./sync";

/** NEW: a version is ready and waits. CHANGED: another tab switched to it, so this tab still runs the old one. */
export type UpdateState = "CURRENT" | "NEW" | "CHANGED" | "UPDATING";
const CHECK_EVERY_MS = 60 * 60_000;

let state: UpdateState = "CURRENT";
let registration: ServiceWorkerRegistration | null = null;
let started = false;
let reloading = false;
let lastCheck = 0;
const watchers = new Set<() => void>();
const set = (next: UpdateState) => { if (next !== state) { state = next; watchers.forEach((watch) => watch()); } };
export const updateState = () => state;
export const watchUpdate = (watch: () => void) => { watchers.add(watch); return () => void watchers.delete(watch); };

export function startAppWorker() {
  if (started || !("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
  started = true;
  const hadWorker = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Only the tab where someone chose to update reloads. Other tabs may hold an unfinished order.
    if (state === "UPDATING" && !reloading) { reloading = true; window.location.reload(); }
    else if (hadWorker) set("CHANGED");
  });
  void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then((found) => {
    registration = found;
    const look = () => { if (found.waiting && navigator.serviceWorker.controller && state === "CURRENT") set("NEW"); };
    look();
    found.addEventListener("updatefound", () => found.installing?.addEventListener("statechange", look));
    lastCheck = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || Date.now() - lastCheck < CHECK_EVERY_MS) return;
      lastCheck = Date.now();
      void found.update().catch(() => {});
    });
  }).catch(() => {});
}

/** Returns false while sales are being sent, so an update never cuts one off. */
export function updateNow() {
  if (syncNow().running) return false;
  if (state === "CHANGED" || !registration?.waiting) { window.location.reload(); return true; }
  set("UPDATING");
  registration.waiting.postMessage("USE_NEW_VERSION");
  return true;
}
