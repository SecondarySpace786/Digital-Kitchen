export const DEMO_RESTAURANT_SLUG = "tableos-demo";
export const DEMO_RESTAURANT_NAME = "Digital Restaurant Demo";
export const DEMO_EMAIL_DOMAIN = "@demo.tableos.invalid";

export type DemoPresetKey = "small" | "medium" | "large" | "custom";

export interface DemoPresetCounts {
  tables: number;
  menuItems: number;
  staff: number;
  customers: number;
  orders: number;
  reservations: number;
  deliveries: number;
  reviews: number;
  ingredients: number;
  suppliers: number;
  purchaseOrders: number;
}

export const DEMO_PRESETS: Record<Exclude<DemoPresetKey, "custom">, DemoPresetCounts> = {
  small: {
    tables: 10,
    menuItems: 30,
    staff: 5,
    customers: 50,
    orders: 200,
    reservations: 25,
    deliveries: 25,
    reviews: 40,
    ingredients: 40,
    suppliers: 6,
    purchaseOrders: 20,
  },
  medium: {
    tables: 40,
    menuItems: 100,
    staff: 30,
    customers: 300,
    orders: 1500,
    reservations: 100,
    deliveries: 150,
    reviews: 200,
    ingredients: 150,
    suppliers: 15,
    purchaseOrders: 100,
  },
  large: {
    tables: 100,
    menuItems: 250,
    staff: 80,
    customers: 1000,
    orders: 4000, // safe synchronous cap; user can generate additional batches
    reservations: 250,
    deliveries: 400,
    reviews: 400,
    ingredients: 200,
    suppliers: 25,
    purchaseOrders: 180,
  },
};

export const HISTORICAL_RANGE_DAYS = {
  today: 1,
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "180d": 180,
  "365d": 365,
} as const;

export type HistoricalRangeKey = keyof typeof HISTORICAL_RANGE_DAYS;

export function isDemoRestaurantSlug(slug?: string | null): boolean {
  if (!slug) return false;
  return slug === DEMO_RESTAURANT_SLUG || slug.startsWith(`${DEMO_RESTAURANT_SLUG}-`);
}

export function isDemoEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);
}

/**
 * Disabled by default in production unless DEMO_MODE_ENABLED="true" is explicitly set.
 */
export function isDemoGenerationAllowed(): boolean {
  if (process.env.DEMO_MODE_ENABLED === "true") return true;
  if (process.env.DEMO_MODE_ENABLED === "false") return false;
  return process.env.NODE_ENV !== "production";
}
