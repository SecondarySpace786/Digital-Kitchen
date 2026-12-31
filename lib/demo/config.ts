export const DEMO_RESTAURANT_NAME = "Digital Restaurant Demo";
export const DEMO_EMAIL_DOMAIN = "@demo.tableos.invalid";

/** Not an assignable number in any network, so a demo "Call" button reaches nobody. */
export const demoPhone = (n: number) => `+92000${String(n).padStart(7, "0")}`;

/** Demo automations have known ids, so points they gave can name the rule behind them. */
export const demoRuleId = (restaurantId: string, name: string) => `${restaurantId}_rule_${name}`;

export const PRESET_KEYS = ["small", "medium", "large"] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];

export interface DemoCounts {
  tables: number;
  menuItems: number;
  staff: number;
  customers: number;
  orders: number;
  reservations: number;
  reviews: number;
  ingredients: number;
  suppliers: number;
}

export const DEMO_PRESETS: Record<PresetKey, DemoCounts> = {
  small: { tables: 10, menuItems: 30, staff: 8, customers: 50, orders: 200, reservations: 30, reviews: 40, ingredients: 45, suppliers: 6 },
  medium: { tables: 40, menuItems: 100, staff: 30, customers: 300, orders: 1500, reservations: 115, reviews: 200, ingredients: 150, suppliers: 15 },
  large: { tables: 100, menuItems: 250, staff: 80, customers: 1000, orders: 10_000, reservations: 250, reviews: 500, ingredients: 200, suppliers: 25 },
};

/** Presets describe about a quarter. A longer history gets more orders, so every month stays busy enough to compare. */
export const countsFor = (preset: PresetKey, days: number): DemoCounts => {
  const counts = DEMO_PRESETS[preset];
  return { ...counts, orders: Math.min(COUNT_LIMITS.orders[1], Math.round(counts.orders * Math.max(1, days / 90))) };
};

export const COUNT_LIMITS: Record<keyof DemoCounts, [number, number]> = {
  tables: [6, 150], menuItems: [15, 300], staff: [8, 100], customers: [10, 2000], orders: [20, 10_000],
  reservations: [20, 500], reviews: [0, 1000], ingredients: [45, 250], suppliers: [3, 30],
};

export const RANGE_DAYS = { today: 1, "7d": 7, "30d": 30, "90d": 90, "180d": 180, "365d": 365 } as const;
export type RangeKey = keyof typeof RANGE_DAYS;

export const SIM_SPEEDS = { slow: 60_000, normal: 15_000, busy: 5_000, rush: 1_500 } as const;
export const SIM_LIMITS = { minIntervalMs: 1_000, maxIntervalMs: 300_000, maxEvents: 500, maxMinutes: 60 };

/** Off in production unless DEMO_MODE_ENABLED="true". */
export function isDemoGenerationAllowed(env: Partial<NodeJS.ProcessEnv> = process.env): boolean {
  if (env.DEMO_MODE_ENABLED === "true") return true;
  if (env.DEMO_MODE_ENABLED === "false") return false;
  return env.NODE_ENV !== "production";
}
