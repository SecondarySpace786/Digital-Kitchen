interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

export type Platform = "ios" | "android" | "mac-safari" | "desktop" | "other";

let offered: InstallEvent | null = null;
let installed = false;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((watch) => watch());

/** The browser offers installation once, soon after loading. It is kept for a button and never shown by itself. */
export function watchInstall(watch: () => void) {
  if (!watchers.size) {
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
  }
  watchers.add(watch);
  return () => void watchers.delete(watch);
}
function onOffer(event: Event) { event.preventDefault(); offered = event as InstallEvent; tell(); }
function onInstalled() { offered = null; installed = true; tell(); }

export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const installState = () => (installed || isStandalone() ? "installed" : offered ? "ready" : "manual") as "installed" | "ready" | "manual";

export async function install() {
  const event = offered;
  if (!event) return false;
  // The browser accepts each offer once.
  offered = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  tell();
  return outcome === "accepted";
}

export function platformOf(agent: string, touchPoints = 0): Platform {
  // An iPad calls itself a Mac, but a Mac has no touch screen.
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return "ios";
  if (/Android/.test(agent)) return "android";
  if (/Macintosh/.test(agent) && /Safari\//.test(agent) && !/Chrome|Chromium|Edg/.test(agent)) return "mac-safari";
  return /Chrome|Chromium|Edg/.test(agent) ? "desktop" : "other";
}

export const INSTALL_STEPS: Record<Platform, string[]> = {
  ios: ["Open this page in Safari.", "Tap the Share button.", "Choose Add to Home Screen, then Add."],
  android: ["Open the browser menu (three dots).", "Choose Install app or Add to Home screen.", "Confirm with Install."],
  "mac-safari": ["Open the File menu in Safari.", "Choose Add to Dock, then Add."],
  desktop: ["Click the install icon at the right end of the address bar.", "Or open the browser menu and choose Install TableOS. In Edge it is under Apps.", "Confirm with Install."],
  other: ["This browser cannot install apps.", "Open TableOS in Chrome, Edge or Safari to install it."],
};
