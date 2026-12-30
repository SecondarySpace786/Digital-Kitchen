import { detectAllergenConflicts, dishMatchesDietary, type DietaryPreferences } from "@/lib/cx/allergens";
import type { RecommendableDish } from "@/lib/cx/recommendations";

export const SPICE_LEVELS = ["NONE", "MILD", "MEDIUM", "HOT", "EXTRA_HOT"] as const;
export type MenuSort = "default" | "popular" | "low" | "high" | "quick";
export type Mood = "CHEF" | "QUICK" | "SPICY" | "LIGHT" | "VALUE";

export interface FilterableDish extends RecommendableDish {
  categoryId: string;
  description: string | null;
  ingredients: string[];
  basePrice: number;
  spiceLevel: string;
  prepTimeMinutes: number;
  variants: { priceDelta: number }[];
}

export interface MenuFilter {
  categoryId: string;
  search: string;
  sort: MenuSort;
  maxPrice: number | null;
  maxSpice: string;
  availableOnly: boolean;
  favouritesOnly: boolean;
}
export const NO_FILTER: MenuFilter = { categoryId: "", search: "", sort: "default", maxPrice: null, maxSpice: "EXTRA_HOT", availableOnly: false, favouritesOnly: false };

const spiceRank = (level: string) => SPICE_LEVELS.indexOf(level as (typeof SPICE_LEVELS)[number]);
export const priceFrom = (dish: Pick<FilterableDish, "basePrice" | "variants">) =>
  dish.basePrice + (dish.variants.length ? Math.min(...dish.variants.map((v) => v.priceDelta)) : 0);

const COMPARE: Record<Exclude<MenuSort, "default">, (a: FilterableDish, b: FilterableDish) => number> = {
  popular: (a, b) => b.soldRecently - a.soldRecently,
  low: (a, b) => priceFrom(a) - priceFrom(b),
  high: (a, b) => priceFrom(b) - priceFrom(a),
  quick: (a, b) => a.prepTimeMinutes - b.prepTimeMinutes,
};

/** Every word of the search must appear somewhere on the dish. Sold-out dishes come last. */
export function filterMenu<T extends FilterableDish>(dishes: readonly T[], filter: MenuFilter, diet: DietaryPreferences, favourites: readonly string[]): T[] {
  const words = filter.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = dishes.filter((dish) => {
    if (filter.categoryId && dish.categoryId !== filter.categoryId) return false;
    if (filter.availableOnly && !dish.isAvailable) return false;
    if (filter.favouritesOnly && !favourites.includes(dish.id)) return false;
    if (filter.maxPrice !== null && priceFrom(dish) > filter.maxPrice) return false;
    if (spiceRank(dish.spiceLevel) > spiceRank(filter.maxSpice)) return false;
    if (!dishMatchesDietary(dish, diet)) return false;
    const text = `${dish.name} ${dish.description ?? ""} ${dish.categoryName} ${dish.ingredients.join(" ")}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const compare = filter.sort === "default" ? () => 0 : COMPARE[filter.sort];
  return found.sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable) || compare(a, b));
}

/** Up to four dishes for a mood and a budget. Only dishes that can be ordered and suit the guest. */
export function findByMood<T extends FilterableDish>(dishes: readonly T[], mood: Mood, budget: number | null, diet: DietaryPreferences): T[] {
  const pool = dishes.filter((d) => d.isAvailable && (budget === null || priceFrom(d) <= budget) && dishMatchesDietary(d, diet) && !detectAllergenConflicts(d.allergens, diet.allergens).length);
  const pick = {
    CHEF: () => pool.filter((d) => d.isFeatured),
    QUICK: () => pool.filter((d) => d.prepTimeMinutes > 0 && d.prepTimeMinutes <= 15).sort(COMPARE.quick),
    SPICY: () => pool.filter((d) => spiceRank(d.spiceLevel) >= 2).sort((a, b) => spiceRank(b.spiceLevel) - spiceRank(a.spiceLevel)),
    LIGHT: () => pool.filter((d) => d.isVegetarian || d.isVegan),
    VALUE: () => [...pool].sort(COMPARE.low),
  }[mood]();
  return pick.slice(0, 4);
}
