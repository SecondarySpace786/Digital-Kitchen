/** What the cloud last heard from a branch. Nothing here claims to know what a silent branch is doing now. */
export interface Signals {
  operating: string;
  /** Last request from a signed-in employee, or last order saved. */
  lastContactAt: Date | null;
  hub: { lastSeenAt: Date | null; resting: boolean; pending: number; review: number; devicesOnline: number; kitchensOnline: number; databaseOk: boolean } | null;
  /** Offline sales and Hub operations that need a person. */
  conflicts: number;
  simulated?: boolean;
}

export const HEALTH = {
  ONLINE: { label: "Online", tone: "good" },
  LOCAL: { label: "Local network reported", tone: "info" },
  PENDING: { label: "Synchronization pending", tone: "wait" },
  ACTION: { label: "Action required", tone: "bad" },
  UNKNOWN: { label: "Offline or unknown", tone: "plain" },
} as const;
export type HealthState = keyof typeof HEALTH;

export interface Limits { quietMinutes: number; waitingOperations: number }
export interface Health { state: HealthState; why: string; lastContactAt: Date | null; /** The figures below are from an earlier moment. */ stale: boolean; hubOnline: boolean | null }

const MINUTE = 60_000;
/** The same limits the Hub page uses: a resting Hub calls every ten minutes. */
export const hubReached = (hub: { lastSeenAt: Date | null; resting: boolean }, now: number) => !!hub.lastSeenAt && now - hub.lastSeenAt.getTime() < (hub.resting ? 12 * MINUTE : 150_000);

const ago = (at: Date, now: number) => {
  const minutes = Math.max(0, Math.round((now - at.getTime()) / MINUTE));
  return minutes < 60 ? `${minutes} min ago` : minutes < 2880 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`;
};

export function healthOf(s: Signals, limits: Limits, at = new Date()): Health {
  const now = at.getTime();
  const hubOnline = s.hub ? hubReached(s.hub, now) : null;
  const last = [s.lastContactAt, s.hub?.lastSeenAt ?? null].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const staffHere = !!s.lastContactAt && now - s.lastContactAt.getTime() < limits.quietMinutes * MINUTE;
  const stale = s.hub ? !hubOnline : !staffHere;
  const result = (state: HealthState, why: string): Health => ({ state, why, lastContactAt: last, stale, hubOnline });
  if (["SUSPENDED", "ARCHIVED", "SCHEDULED"].includes(s.operating)) return result("UNKNOWN", "The branch is not in use.");
  const review = Math.max(s.conflicts, s.hub?.review ?? 0);
  if (review > 0) return result("ACTION", `${review} ${review === 1 ? "sale or change needs" : "sales or changes need"} a decision.`);
  if (s.hub && !s.hub.databaseOk) return result("ACTION", "The Local Hub reported a problem with its database.");
  if (s.hub && !hubOnline && !s.hub.resting) return result(staffHere ? "ACTION" : "UNKNOWN", s.hub.lastSeenAt ? `The Local Hub was last heard ${ago(s.hub.lastSeenAt, now)}.` : "The Local Hub has not reported yet.");
  if (s.hub?.pending) return result("PENDING", `${s.hub.pending} ${s.hub.pending === 1 ? "operation waits" : "operations wait"} to be sent${s.hub.pending >= limits.waitingOperations ? ", more than usual" : ""}.`);
  if (staffHere) return result("ONLINE", "Staff screens are connected.");
  if (s.hub && hubOnline) return result("LOCAL", s.hub.devicesOnline ? `The Hub reports ${s.hub.devicesOnline} connected ${s.hub.devicesOnline === 1 ? "device" : "devices"}.` : "The Hub is connected. No device is working.");
  return result("UNKNOWN", last ? `Last contact ${ago(last, now)}.` : "No contact yet.");
}
