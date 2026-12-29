export const COMMON_ALLERGENS = [
  "Milk",
  "Eggs",
  "Peanuts",
  "Tree Nuts",
  "Wheat",
  "Gluten",
  "Soy",
  "Fish",
  "Shellfish",
  "Sesame",
] as const;

export type CommonAllergen = (typeof COMMON_ALLERGENS)[number];

export interface DietaryPreferences {
  allergens: string[];
  vegetarianOnly: boolean;
  veganOnly: boolean;
  glutenFreeOnly: boolean;
}

export const EMPTY_DIETARY_PREFERENCES: DietaryPreferences = {
  allergens: [],
  vegetarianOnly: false,
  veganOnly: false,
  glutenFreeOnly: false,
};

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Returns any allergen names disclosed on a dish that conflict with
 * the customer's voluntarily declared allergen preferences.
 */
export function detectAllergenConflicts(
  dishAllergens: readonly string[] | null | undefined,
  userAllergens: readonly string[] | null | undefined
): string[] {
  if (!dishAllergens?.length || !userAllergens?.length) return [];
  const wanted = new Set(userAllergens.map(norm).filter(Boolean));
  const conflicts: string[] = [];
  for (const allergen of dishAllergens) {
    const n = norm(allergen);
    if (!n) continue;
    for (const u of wanted) {
      if (n === u || n.includes(u) || u.includes(n)) {
        conflicts.push(allergen);
        break;
      }
    }
  }
  return Array.from(new Set(conflicts));
}

export function dishMatchesDietary(
  dish: { isVegetarian?: boolean; isVegan?: boolean; isGlutenFree?: boolean },
  prefs: DietaryPreferences
): boolean {
  if (prefs.veganOnly && !dish.isVegan) return false;
  if (prefs.vegetarianOnly && !dish.isVegetarian && !dish.isVegan) return false;
  if (prefs.glutenFreeOnly && !dish.isGlutenFree) return false;
  return true;
}

export function formatAllergyKitchenNote(userAllergens: readonly string[]): string {
  const clean = userAllergens.map((a) => a.trim()).filter(Boolean);
  if (clean.length === 0) return "";
  return `ALLERGY ALERT: ${clean.join(", ")}`;
}
