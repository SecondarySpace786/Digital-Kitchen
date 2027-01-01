/**
 * Phase 11 — Smart Order Numbering & Standardized Fulfillment Display Helper
 *
 * Permanent public order numbers strictly follow:
 *   ORD-XXXXXX  (6 random numeric digits, 100000–999999, zero letters/UUIDs)
 * Offline temporary references follow:
 *   LOCAL-XXXXXX
 */

export const PUBLIC_ORDER_NUMBER_RE = /^ORD-[1-9][0-9]{5}$/;
export const LOCAL_ORDER_NUMBER_RE = /^LOCAL-[1-9][0-9]{5}$/;
export const ORDER_NUMBER_SPACE = 900_000;

/**
 * Generates a cryptographically strong 6-digit number in [100000, 999999].
 * Works in Node.js and modern browsers via globalThis.crypto.
 */
export function randomSixDigitNumber(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return 100_000 + (buf[0] % ORDER_NUMBER_SPACE);
}

export function generatePublicOrderNumber(): string {
  return `ORD-${randomSixDigitNumber()}`;
}

export function generateLocalOrderNumber(): string {
  return `LOCAL-${randomSixDigitNumber()}`;
}

export function isValidPublicOrderNumber(value: string | null | undefined): boolean {
  return Boolean(value && PUBLIC_ORDER_NUMBER_RE.test(value.trim()));
}

/**
 * Bounded collision-retry generator for restaurant-scoped uniqueness.
 * Never enters an infinite loop and never relies solely on pre-checks.
 */
export async function generateUniqueOrderNumber(
  exists: (candidate: string) => Promise<boolean>,
  maxAttempts = 12
): Promise<string> {
  for (let i = 0; i < maxAttempts; i++) {
    const candidate = generatePublicOrderNumber();
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error("Could not allocate a unique 6-digit order number after bounded retries.");
}

/**
 * Normalizes order-number searches so staff can type `ORD-482731`, `482731`,
 * legacy alphanumeric codes, or `LOCAL-482731`.
 */
export function normalizeOrderSearchQuery(raw: string): string {
  const trimmed = raw.trim().toUpperCase().replace(/^#/, "");
  if (/^[1-9][0-9]{5}$/.test(trimmed)) {
    return `ORD-${trimmed}`;
  }
  return trimmed;
}

const VIRTUAL_TABLE_NAMES = new Set([
  "DELIVERY",
  "DELIVERY-01",
  "TAKEAWAY",
  "TAKEAWAY-01",
  "PICKUP",
  "PICKUP-01",
  "ONLINE",
  "COUNTER",
  "POS",
  "NULL",
  "UNDEFINED",
]);

export type FulfillmentKind = "DINE_IN" | "DELIVERY" | "TAKEAWAY" | "PICKUP";

export interface OrderLocationInfo {
  kind: FulfillmentKind;
  label: string;
  isPhysicalTable: boolean;
  badgeClass: string;
}

/**
 * Authoritative order location display helper.
 * Prevents "Table DELIVERY", "Table TAKEAWAY", "Table undefined", and "Table Table T-08".
 */
export function formatOrderLocation(input: {
  orderType?: string | null;
  tableNumber?: string | null;
}): OrderLocationInfo {
  const type = (input.orderType ?? "").trim().toUpperCase();
  const rawTable = (input.tableNumber ?? "").trim();
  const cleanedTable = rawTable.replace(/^table\s+/i, "").trim();
  const upperTable = cleanedTable.toUpperCase();

  if (type === "DELIVERY" || upperTable === "DELIVERY" || upperTable === "DELIVERY-01") {
    return {
      kind: "DELIVERY",
      label: "Delivery",
      isPhysicalTable: false,
      badgeClass:
        "bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60",
    };
  }

  if (type === "PICKUP" || upperTable === "PICKUP" || upperTable === "PICKUP-01") {
    return {
      kind: "PICKUP",
      label: "Pickup",
      isPhysicalTable: false,
      badgeClass:
        "bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60",
    };
  }

  if (type === "TAKEAWAY" || upperTable === "TAKEAWAY" || upperTable === "TAKEAWAY-01") {
    return {
      kind: "TAKEAWAY",
      label: "Takeaway",
      isPhysicalTable: false,
      badgeClass:
        "bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60",
    };
  }

  if (cleanedTable && !VIRTUAL_TABLE_NAMES.has(upperTable)) {
    return {
      kind: "DINE_IN",
      label: `Table ${cleanedTable}`,
      isPhysicalTable: true,
      badgeClass:
        "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    };
  }

  return {
    kind: "TAKEAWAY",
    label: "Counter",
    isPhysicalTable: false,
    badgeClass:
      "bg-zinc-100 text-zinc-700 border border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  };
}
