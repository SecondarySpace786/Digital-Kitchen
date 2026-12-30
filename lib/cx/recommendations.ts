import { detectAllergenConflicts, dishMatchesDietary, type DietaryPreferences } from "@/lib/cx/allergens";

export interface RecommendableDish {
  id: string;
  name: string;
  categoryName: string;
  isAvailable: boolean;
  isFeatured: boolean;
  soldRecently: number;
  orderedWith: string[];
  allergens: string[];
  isVegetarian: boolean;
  isVegan: boolean;
  isGlutenFree: boolean;
}

export type RecommendationKey = "together" | "complete" | "drinks" | "desserts" | "popular" | "chefs";

const DRINK = /drink|beverage|shake|juice|\btea\b|chai|coffee|latte|soda|cola|mojito|margarita|lassi|water/i;
const DESSERT = /dessert|cake|ice\s*cream|sweet|brownie|pudding|gulab|kheer|waffle/i;
const SIDE = /\bsides?\b|fries|bread|salad|starter|appeti[sz]er|\bdips?\b|raita|naan|roti/i;

/**
 * Suggestions worked out from this restaurant's own sales and menu. Sold-out dishes,
 * dishes already chosen, and dishes against the guest's diet or allergies are left out.
 * No dish is suggested twice.
 */
export function buildDishRecommendations<T extends RecommendableDish>(
  dishes: readonly T[], chosenIds: readonly string[], options: { prefs?: DietaryPreferences; maxPerGroup?: number } = {},
): { key: RecommendationKey; items: T[] }[] {
  const { prefs, maxPerGroup = 4 } = options;
  const chosen = dishes.filter((d) => chosenIds.includes(d.id));
  const used = new Set(chosenIds);
  const suits = (d: T) => d.isAvailable && (!prefs || (dishMatchesDietary(d, prefs) && !detectAllergenConflicts(d.allergens, prefs.allergens).length));
  const kind = (d: T) => `${d.categoryName} ${d.name}`;
  const pool = dishes.filter(suits).sort((a, b) => b.soldRecently - a.soldRecently || Number(b.isFeatured) - Number(a.isFeatured));

  const groups: { key: RecommendationKey; items: T[] }[] = [];
  const offer = (key: RecommendationKey, candidates: T[]) => {
    const items = candidates.filter((d) => !used.has(d.id)).slice(0, maxPerGroup);
    items.forEach((d) => used.add(d.id));
    if (items.length) groups.push({ key, items });
  };

  if (chosen.length) {
    const partners = new Set(chosen.flatMap((d) => d.orderedWith));
    offer("together", pool.filter((d) => partners.has(d.id)));
    if (!chosen.some((d) => DRINK.test(kind(d)))) offer("drinks", pool.filter((d) => DRINK.test(kind(d))));
    if (!chosen.some((d) => DESSERT.test(kind(d)))) offer("desserts", pool.filter((d) => DESSERT.test(kind(d))));
    offer("complete", pool.filter((d) => SIDE.test(kind(d))));
  }
  offer("popular", pool.filter((d) => d.soldRecently > 0));
  offer("chefs", pool.filter((d) => d.isFeatured));
  return groups;
}
