import type { Mode } from "@/lib/local-hub/browser";
import type { LinkState } from "@/lib/local-hub/client";
import type { Reach } from "@/lib/offline/connection";

export type Light = "green" | "blue" | "orange" | "purple" | "red" | "grey";
export const LIGHTS: Record<Light, { dot: string; text: string }> = {
  green: { dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" }, blue: { dot: "bg-sky-500", text: "text-sky-700 dark:text-sky-400" }, orange: { dot: "bg-amber-500", text: "text-amber-700 dark:text-amber-400" },
  purple: { dot: "bg-violet-500", text: "text-violet-700 dark:text-violet-400" }, red: { dot: "bg-rose-500", text: "text-rose-700 dark:text-rose-400" }, grey: { dot: "bg-zinc-400", text: "text-zinc-500" },
};

export interface Facts { reach: Reach; mode: Mode; link: Pick<LinkState, "phase" | "cloud">; waitingHere: number; problems: number; syncing: boolean }

/** One light and one sentence for everything about the connection, the most important thing first. */
export function summary({ reach, mode, link, waitingHere, problems, syncing }: Facts): { light: Light; label: string; help: string } {
  const { cloud } = link;
  const atHub = link.phase === "READY" && cloud ? cloud : null;
  const decide = problems + (atHub?.review ?? 0);
  const stopped = atHub && ["REPLACED", "COPY", "REFUSED"].includes(atHub.state);
  if (decide) return { light: "red", label: "Action required", help: `${decide} ${decide === 1 ? "entry needs" : "entries need"} a decision.` };
  if (stopped) return { light: "red", label: "Action required", help: "The cloud refuses this Local Hub. Open Settings, Local Network." };
  if (reach === "CHECKING" && mode === "CLOUD") return { light: "grey", label: "Connecting", help: "Checking the connection to the cloud." };
  if (mode === "LOCAL") return { light: "blue", label: "Local Network Active", help: "The internet is away. Devices work together through the Local Hub." };
  if (mode === "DEVICE") return { light: "orange", label: "Device Offline", help: "Other devices cannot see what happens here. Tell the kitchen yourself." };
  const waiting = waitingHere + (atHub?.pending ?? 0);
  if (syncing || waiting) return { light: "purple", label: "Synchronizing", help: waiting ? `${waiting} ${waiting === 1 ? "entry is" : "entries are"} on the way to the cloud.` : "Bringing everything up to date." };
  return { light: "green", label: "Cloud Online", help: reach === "SLOW" ? "The cloud answers, but slowly." : "Everything is recorded online." };
}
