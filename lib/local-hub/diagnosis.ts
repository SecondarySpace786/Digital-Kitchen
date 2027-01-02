/** Turns what a browser lets us see into something a person in a restaurant can act on. Browsers never say why a connection failed, so time and the cloud's view have to tell. */

export interface Probe { address: string; result: "open" | "other-hub" | "refused" | "silent"; ms: number }
export interface Evidence { permission: "granted" | "prompt" | "denied" | "unknown"; hasNetwork: boolean; hubOnline: boolean | null; probes: Probe[] }
export type Finding = { ok: boolean; code: string; title: string; advice: string[] };

/** A computer that answers but is not trusted says no at once. One that is not there says nothing. */
const QUICK_MS = 2500;
export const judge = (opened: boolean, ms: number): Probe["result"] => (opened ? "open" : ms < QUICK_MS ? "refused" : "silent");

export function diagnose({ permission, hasNetwork, hubOnline, probes }: Evidence): Finding {
  const good = probes.find((p) => p.result === "open");
  if (good) return { ok: true, code: "OK", title: `The Local Hub answers at ${good.address} in ${Math.round(good.ms)} ms`, advice: [] };
  if (!hasNetwork) return { ok: false, code: "NO_NETWORK", title: "This device is not connected to any network", advice: ["Connect it to the restaurant's Wi-Fi, then test again."] };
  if (permission === "denied") return { ok: false, code: "PERMISSION", title: "This browser may not use the local network", advice: ["Tap the icon left of the address bar, open the site settings and allow “Local network access” for TableOS.", "On an iPhone or iPad: Settings, Privacy & Security, Local Network, and switch on your browser.", "Then test again."] };
  if (!probes.length) return { ok: false, code: "NO_ADDRESS", title: "The address of the Local Hub is not known", advice: ["Scan the pairing code from Settings, Local Network, or connect this device to the internet once."] };
  if (probes.some((p) => p.result === "other-hub")) return { ok: false, code: "OTHER_HUB", title: "Another restaurant's Local Hub answered", advice: ["Check that this device uses your restaurant's own Wi-Fi.", "If the Hub was installed again, pair this device again."] };
  if (probes.some((p) => p.result === "refused")) {
    return { ok: false, code: "NOT_TRUSTED", title: "A computer answers there, but this device does not trust it yet, or the Hub is stopped", advice: [
      "Install the Hub's certificate on this device once. The steps are below.",
      "Check on the Hub's computer that “TableOS Local Hub” is running.",
      "If Windows asked about the firewall, allow private networks.",
    ] };
  }
  return { ok: false, code: "NO_ANSWER", title: hubOnline === false ? "The Local Hub seems to be switched off" : "Nothing answers at the Hub's address", advice: [
    ...(hubOnline === false ? ["Start the Hub's computer and open “TableOS Local Hub”."] : []),
    "Use the same Wi-Fi as the Hub's computer. A guest Wi-Fi keeps devices apart on purpose.",
    "If it is the same Wi-Fi, look in the router for “AP isolation” or “client isolation” and switch it off for the staff network.",
    "On the Hub's computer, set the network to “Private” and allow TableOS Local Hub in the Windows firewall. Do not switch the firewall off.",
  ] };
}
