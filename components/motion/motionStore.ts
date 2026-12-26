import { bootKey, OWNER_KEY, prefsKey } from "@/lib/motion/boot-script";
import { parsePreferences, toBoot, type MotionFeature, type MotionPreferences } from "@/lib/motion/preferences";

const CHANGE_EVENT = "tableos-motion-change";
const SYSTEM_QUERY = "(prefers-reduced-motion: reduce)";

// Keeps changes working for the session when the browser blocks storage.
const memory = new Map<string, string>();
let cached: { raw: string | null; prefs: MotionPreferences } | undefined;

function read(key: string) {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string) {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The in-memory copy still applies.
  }
}

const owner = () => read(OWNER_KEY) ?? "guest";

export function readPreferences() {
  const raw = read(prefsKey(owner()));
  if (!cached || cached.raw !== raw) cached = { raw, prefs: parsePreferences(raw) };
  return cached.prefs;
}

export function applyPreferences() {
  const boot = toBoot(readPreferences());
  const root = document.documentElement;
  const none = boot.none || (boot.reduce === "system" && window.matchMedia(SYSTEM_QUERY).matches);
  if (none) root.dataset.motion = "none";
  else delete root.dataset.motion;
  root.dataset.motionOff = boot.off;
  root.style.setProperty("--motion-scale", String(boot.scale));
  root.style.setProperty("--loader-ms", `${boot.loaderMs}ms`);
}

function changed() {
  write(bootKey(owner()), JSON.stringify(toBoot(readPreferences())));
  applyPreferences();
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function savePreferences(prefs: MotionPreferences) {
  write(prefsKey(owner()), JSON.stringify(prefs));
  changed();
}

/** Preferences are kept per account on each device. */
export function setMotionOwner(id: string) {
  if (id === owner()) return;
  write(OWNER_KEY, id);
  changed();
}

export function subscribePreferences(callback: () => void) {
  const system = window.matchMedia(SYSTEM_QUERY);
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  system.addEventListener("change", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
    system.removeEventListener("change", callback);
  };
}

/** Whether scripted motion of this kind may run right now. */
export function motionOn(feature?: MotionFeature) {
  const root = document.documentElement;
  if (root.dataset.motion === "none") return false;
  return !feature || !root.dataset.motionOff?.split(" ").includes(feature);
}
