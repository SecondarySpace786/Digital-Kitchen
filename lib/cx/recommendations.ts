import { detectAllergenConflicts, dishMatchesDietary, type DietaryPreferences } from "@/lib/cx/allergens";

export interface RecommendableDish {
  id: string;
  name: string;
  categoryName: string;
  basePrice: number;
  isFeatured?: boolean;
  todayOrdersCount?: number;
  allergens?: string[];
  isVegetarian?: boolean;
  isVegan?: boolean;
  isGlutenFree?: boolean;
}

export interface RecommendationGroup<T extends RecommendableDish> {
  key: "complete" | "drinks" | "desserts" | "trending" | "chefs";
  title: string;
  items: T[];
}

const DRINK_RE = /drink|beverage|shake|juice|tea|coffee|soda|mojito|margarita|lassi|water/i;
const DESSERT_RE = /dessert|cake|ice\s*cream|sweet|brownie|pudding|gulab|kheer|waffle/i;
const SIDE_RE = /side|fries|bread|salad|starter|appetizer|dip|sauce|raita|naan|roti/i;

/**
 * Deterministic, zero-AI-cost food recommendation engine using real menu,
 * category, popularity, and customer dietary/allergen preferences.
 */
export function buildDishRecommendations<T extends RecommendableDish>(
  allDishes: readonly T[],
  cartDishIds: readonly string[],
  options?: {
    prefs?: DietaryPreferences;
    maxPerGroup?: number;
  }
): RecommendationGroup<T>[] {
  const max = options?.maxPerGroup ?? 4;
  const inCart = new Set(cartDishIds);
  const prefs = options?.prefs;

  const eligible = allDishes.filter((dish) => {
    if (inCart.has(dish.id)) return false;
    if (prefs) {
      if (!dishMatchesDietary(dish, prefs)) return false;
      if (detectAllergenConflicts(dish.allergens, prefs.allergens).length > 0) return false;
    }
    return true;
  });

  const hasDrinkInCart = allDishes.some(
    (d) => inCart.has(d.id) && DRINK_RE.test(`${d.categoryName} ${d.name}`)
  );
  const hasDessertInCart = allDishes.some(
    (d) => inCart.has(d.id) && DESSERT_RE.test(`${d.categoryName} ${d.name}`)
  );

  const byPopularity = (a: T, b: T) =>
    (b.todayOrdersCount ?? 0) - (a.todayOrdersCount ?? 0) ||
    Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));

  const groups: RecommendationGroup<T>[] = [];

  if (cartDishIds.length > 0) {
    const sides = eligible
      .filter((d) => SIDE_RE.test(`${d.categoryName} ${d.name}`))
      .sort(byPopularity)
      .slice(0, max);
    if (sides.length > 0) {
      groups.push({ key: "complete", title: "Complete Your Meal", items: sides });
    }
  }

  if (!hasDrinkInCart) {
    const drinks = eligible
      .filter((d) => DRINK_RE.test(`${d.categoryName} ${d.name}`))
      .sort(byPopularity)
      .slice(0, max);
    if (drinks.length > 0) {
      groups.push({ key: "drinks", title: "Recommended Drinks", items: drinks });
    }
  }

  if (!hasDessertInCart) {
    const desserts = eligible
      .filter((d) => DESSERT_RE.test(`${d.categoryName} ${d.name}`))
      .sort(byPopularity)
      .slice(0, max);
    if (desserts.length > 0) {
      groups.push({ key: "desserts", title: "Recommended Desserts", items: desserts });
    }
  }

  const trending = eligible
    .filter((d) => (d.todayOrdersCount ?? 0) > 0)
    .sort(byPopularity)
    .slice(0, max);
  if (trending.length > 0) {
    groups.push({ key: "trending", title: "Trending Today", items: trending });
  }

  const chefs = eligible
    .filter((d) => d.isFeatured)
    .sort(byPopularity)
    .slice(0, max);
  if (chefs.length > 0) {
    groups.push({ key: "chefs", title: "Chef's Picks", items: chefs });
  }

  return groups;
}
