export const MOTION_FEATURES = [
  "sidebar",
  "loader",
  "counters",
  "cards",
  "charts",
  "pages",
  "buttons",
  "notifications",
  "shimmer",
] as const;

export type MotionFeature = (typeof MOTION_FEATURES)[number];

export const SPEED_SCALE = { fast: 0.7, normal: 1, slow: 1.4 } as const;
export const LOADER_DURATIONS = [500, 1000, 1500, 2000] as const;
export const REDUCED_MODES = ["system", "on", "off"] as const;

export interface MotionPreferences {
  enabled: boolean;
  speed: keyof typeof SPEED_SCALE;
  loaderDuration: (typeof LOADER_DURATIONS)[number];
  reducedMotion: (typeof REDUCED_MODES)[number];
  features: Record<MotionFeature, boolean>;
}

export const DEFAULT_PREFERENCES: MotionPreferences = {
  enabled: true,
  speed: "normal",
  loaderDuration: 2000,
  reducedMotion: "system",
  features: Object.fromEntries(MOTION_FEATURES.map((f) => [f, true])) as Record<MotionFeature, boolean>,
};

/** What the document needs, small enough for the pre-paint script to apply. */
export interface MotionBoot {
  none: boolean;
  reduce: MotionPreferences["reducedMotion"];
  off: string;
  scale: number;
  loaderMs: number;
}

export function parsePreferences(raw: string | null): MotionPreferences {
  let stored: Partial<MotionPreferences> = {};
  try {
    stored = JSON.parse(raw ?? "{}") ?? {};
  } catch {
    return DEFAULT_PREFERENCES;
  }
  const d = DEFAULT_PREFERENCES;
  return {
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : d.enabled,
    speed: stored.speed && stored.speed in SPEED_SCALE ? stored.speed : d.speed,
    loaderDuration: LOADER_DURATIONS.find((ms) => ms === stored.loaderDuration) ?? d.loaderDuration,
    reducedMotion: REDUCED_MODES.find((mode) => mode === stored.reducedMotion) ?? d.reducedMotion,
    features: Object.fromEntries(
      MOTION_FEATURES.map((f) => [f, stored.features?.[f] !== false]),
    ) as Record<MotionFeature, boolean>,
  };
}

export function toBoot(prefs: MotionPreferences): MotionBoot {
  return {
    none: !prefs.enabled || prefs.reducedMotion === "on",
    reduce: prefs.reducedMotion,
    off: MOTION_FEATURES.filter((f) => !prefs.features[f]).join(" "),
    scale: SPEED_SCALE[prefs.speed],
    loaderMs: prefs.loaderDuration,
  };
}
