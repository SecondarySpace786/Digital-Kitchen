/** Sharing one menu between branches. A branch keeps every value it changed itself. */

export interface OptionValue { name: string; priceDelta: number; isDefault?: boolean; groupName?: string; isRequired?: boolean; maxSelect?: number }

export interface DishValues {
  name: string;
  description: string | null;
  basePrice: number;
  imageUrl: string | null;
  allergens: string[];
  spiceLevel: string;
  prepTimeMinutes: number;
  isVegetarian: boolean;
  isVegan: boolean;
  isGlutenFree: boolean;
  isFeatured: boolean;
  sortOrder: number;
  /** Name of the category. */
  category: string;
  /** Code of the kitchen station. */
  station: string | null;
  variants: OptionValue[];
  modifiers: OptionValue[];
}

export type DishField = keyof DishValues;

export const DISH_FIELDS: Record<DishField, string> = {
  name: "Name", description: "Description", basePrice: "Price", imageUrl: "Photo", allergens: "Allergens", spiceLevel: "Spice level", prepTimeMinutes: "Preparation time",
  isVegetarian: "Vegetarian", isVegan: "Vegan", isGlutenFree: "Gluten free", isFeatured: "Featured", sortOrder: "Position", category: "Category", station: "Kitchen station",
  variants: "Sizes", modifiers: "Extras",
};
export const DISH_FIELD_KEYS = Object.keys(DISH_FIELDS) as DishField[];
export const isDishField = (key: string): key is DishField => key in DISH_FIELDS;

const stable = (value: unknown): string =>
  Array.isArray(value) ? `[${value.map(stable).join()}]`
    : value && typeof value === "object" ? `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}:${stable(v)}`).join()}}`
      : JSON.stringify(value ?? null);
export const sameValue = (a: unknown, b: unknown) => stable(a) === stable(b);

/** Fields where the branch has moved away from what head office last sent. */
export const overriddenFields = (current: DishValues, published: Partial<DishValues>): DishField[] =>
  DISH_FIELD_KEYS.filter((field) => field in published && !sameValue(current[field], published[field]));

export type PublishMode = "KEEP" | "REPLACE";

/**
 * What a branch dish should become. KEEP leaves the values the branch changed; REPLACE overwrites them.
 * A station the branch does not have is never forced on it.
 */
export function mergeDish(source: DishValues, current: DishValues, published: Partial<DishValues>, { mode, fields = DISH_FIELD_KEYS, stations }: { mode: PublishMode; fields?: DishField[]; stations: Set<string> }) {
  const kept = mode === "KEEP" ? new Set(overriddenFields(current, published)) : new Set<DishField>();
  // A dish that was never shared counts as the branch's own wherever it differs.
  const unknown = (field: DishField) => mode === "KEEP" && !(field in published);
  const next: Partial<DishValues> = {};
  for (const field of fields) {
    if (kept.has(field) || unknown(field) || sameValue(source[field], current[field])) continue;
    if (field === "station" && source.station && !stations.has(source.station)) continue;
    Object.assign(next, { [field]: source[field] });
  }
  // Sending the same value as the branch's own does not end the branch's choice.
  const sent = Object.fromEntries(fields.filter((field) => !(kept.has(field) && sameValue(source[field], current[field]))).map((field) => [field, source[field]])) as Partial<DishValues>;
  return { next, published: { ...published, ...sent }, kept: [...kept].filter((field) => fields.includes(field)) };
}

export const PRICE_MODES = { PERCENT: "Percentage", AMOUNT: "Fixed amount", SET: "New price" } as const;
export type PriceMode = keyof typeof PRICE_MODES;
export const ROUNDINGS = [0.01, 1, 5, 10, 50] as const;
const MAX_PRICE = 99_999_999;

export function newPrice(price: number, { mode, value, rounding }: { mode: PriceMode; value: number; rounding: number }) {
  const raw = mode === "SET" ? value : mode === "AMOUNT" ? price + value : price * (1 + value / 100);
  const rounded = Math.round(Math.round(raw / rounding) * rounding * 100) / 100;
  return rounded > 0 && rounded <= MAX_PRICE ? rounded : null;
}

export interface MenuChange {
  branchId: string;
  branch: string;
  dish: string;
  /** NEW for a dish that the branch did not have. */
  field: DishField | "NEW";
  before: unknown;
  after: unknown;
}

const short = (value: unknown) => (value === null || value === undefined || value === "" ? "—" : Array.isArray(value) ? value.map((v) => (typeof v === "object" && v ? `${v.name} +${v.priceDelta}` : String(v))).join(", ") || "—" : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value));
export const describeChange = (change: MenuChange) => ({
  ...change, label: change.field === "NEW" ? "New dish" : DISH_FIELDS[change.field], before: short(change.before), after: short(change.after),
});
