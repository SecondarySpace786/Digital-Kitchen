// Safe to import in the browser and on the server.

const PLACEHOLDER_DOMAIN = "@staff.invalid";
const RESTORED_DOMAIN = "@restored.invalid";

export const isRestoredEmail = (email: string) => email.endsWith(RESTORED_DOMAIN);

/** The address to show and mail, or "" for an account without a real one. */
export const contactEmail = (email: string) => (email.endsWith(".invalid") ? "" : email);

/** Accounts without email still need a unique address in the database. */
export const placeholderEmail = () => `${crypto.randomUUID()}${PLACEHOLDER_DOMAIN}`;

export function nextEmployeeId(existing: (string | null)[]): string {
  const highest = existing.reduce(
    (max, code) => Math.max(max, Number(/^EMP-(\d+)$/i.exec(code ?? "")?.[1] ?? 0)),
    0
  );
  return `EMP-${String(highest + 1).padStart(3, "0")}`;
}

export const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const SHIFT_PRESETS = {
  MORNING: { label: "Morning shift", start: "08:00", end: "16:00" },
  EVENING: { label: "Evening shift", start: "16:00", end: "00:00" },
  NIGHT: { label: "Night shift", start: "00:00", end: "08:00" },
  CUSTOM: { label: "Custom shift", start: "09:00", end: "17:00" },
} as const;

export type ShiftKey = keyof typeof SHIFT_PRESETS;

export interface WorkSchedule {
  shift: ShiftKey;
  start: string;
  end: string;
  days: string[];
}

export interface WorkProfile {
  zones: string[];
  stationIds: string[];
  riderCode: string | null;
  schedule: WorkSchedule | null;
}

const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

/** Reads the stored JSON, tolerating records written before a field existed. */
export function parseWorkProfile(value: unknown): WorkProfile {
  const raw = (value ?? {}) as Partial<WorkProfile>;
  return {
    zones: strings(raw.zones),
    stationIds: strings(raw.stationIds),
    riderCode: typeof raw.riderCode === "string" ? raw.riderCode : null,
    schedule: raw.schedule ?? null,
  };
}

export const describeSchedule = (schedule: WorkSchedule | null) =>
  schedule
    ? `${schedule.start}–${schedule.end}, ${schedule.days.join(" ") || "no days set"}`
    : "Not scheduled";
