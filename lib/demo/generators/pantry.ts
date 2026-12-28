import { demoPhone, DEMO_EMAIL_DOMAIN } from "../config";
import type { GeneratorContext } from "../context";
import { DEMO_INGREDIENTS, DEMO_INVENTORY_CATEGORIES, DEMO_STORAGE_LOCATIONS, DEMO_SUPPLIERS } from "../seed-data";
import type { DishRef } from "./menu";
import { personName } from "./setup";

export interface IngredientRef {
  id: string;
  name: string;
  baseUnit: "g" | "ml" | "pc";
  purchaseUnit: string;
  unitFactor: number;
  /** Price of one base unit at the start of the period. */
  baseCost: number;
  supplierId: string;
  locationId: string;
}

export interface SupplierRef {
  id: string;
  name: string;
  termDays: number;
}

const UNITS = { kg: { base: "g", factor: 1000 }, L: { base: "ml", factor: 1000 }, pcs: { base: "pc", factor: 1 } } as const;

/** Base-unit quantity of each ingredient in one serving, chosen by what the dish is. */
const RECIPE_RULES: [RegExp, [string, number][]][] = [
  [/biryani|pulao|rice/i, [["Basmati Rice", 180], ["Cooking Oil", 20], ["Onions", 40], ["Garam Masala", 4]]],
  [/karahi|handi|nihari|shashlik|manchurian|pao/i, [["Tomatoes", 90], ["Onions", 60], ["Cooking Oil", 30], ["Red Chili Powder", 4]]],
  [/burger/i, [["Burger Buns", 1], ["Mayonnaise", 25], ["Tomato Ketchup", 15], ["Takeaway Container", 1]]],
  [/pizza/i, [["All-Purpose Flour", 220], ["Mozzarella Cheese", 140], ["Tomato Ketchup", 40], ["Pizza Box Large", 1]]],
  [/pasta|alfredo|arrabbiata|mac|lasagna/i, [["Penne Pasta", 140], ["Cooking Cream", 60], ["Cheddar Cheese", 30]]],
  [/chow mein/i, [["Fettuccine Pasta", 130], ["Soy Sauce", 20], ["Bell Peppers", 40], ["Cooking Oil", 20]]],
  [/sandwich|panini|philly|sub|toast/i, [["Whole Wheat Flour", 110], ["Cheddar Cheese", 30], ["Mayonnaise", 25], ["Paper Bags", 1]]],
  [/fries|wings|nuggets|sticks|roll/i, [["Potatoes", 150], ["Cooking Oil", 40], ["Takeaway Container", 1]]],
  [/naan|roti|paratha|puri|pancake/i, [["All-Purpose Flour", 110], ["Desi Ghee", 10]]],
  [/chai|tea/i, [["Fresh Milk", 150], ["Tea Leaves", 5], ["White Sugar", 15]]],
  [/coffee|cappuccino|latte/i, [["Coffee Beans", 14], ["Fresh Milk", 160]]],
  [/shake|sundae|scoop|kulfa|kheer/i, [["Fresh Milk", 180], ["White Sugar", 25], ["Cooking Cream", 30]]],
  [/margarita|lemonade|soda|drink|water/i, [["Fresh Mint", 8], ["White Sugar", 20], ["Cold Drink Cups", 1]]],
  [/cake|brownie|jamun|chocolate|cheesecake/i, [["Chocolate Compound", 40], ["All-Purpose Flour", 50], ["Butter Unsalted", 20]]],
  [/chicken|zinger|malai|tikka/i, [["Chicken Boneless", 200]]],
  [/beef|seekh|behari|philly|smash/i, [["Beef Mince", 180]]],
  [/mutton/i, [["Mutton Fresh", 250]]],
  [/fish/i, [["Fish Fillet", 220]]],
  [/daal|paneer|chana|soup|omelette/i, [["Onions", 50], ["Desi Ghee", 15], ["Salt Iodized", 5]]],
];

export function recipeFor(name: string): Map<string, number> {
  const lines = new Map<string, number>();
  for (const [pattern, ingredients] of RECIPE_RULES) {
    if (!pattern.test(name)) continue;
    for (const [ingredient, quantity] of ingredients) lines.set(ingredient, Math.max(lines.get(ingredient) ?? 0, quantity));
  }
  return lines.size ? lines : new Map([["Salt Iodized", 5], ["Cooking Oil", 20]]);
}

export function pantry(ctx: GeneratorContext) {
  const { world, rng, restaurantId } = ctx;
  const categoryIds = new Map<string, string>();
  DEMO_INVENTORY_CATEGORIES.forEach((name, sortOrder) => {
    const id = ctx.id("invcat");
    categoryIds.set(name, id);
    world.inventoryCategory.push({ id, restaurantId, name, sortOrder });
  });
  const locations = DEMO_STORAGE_LOCATIONS.map((name) => {
    const id = ctx.id("location");
    world.storageLocation.push({ id, restaurantId, name });
    return id;
  });

  const suppliers: SupplierRef[] = [];
  for (let i = 0; i < ctx.counts.suppliers; i++) {
    const id = ctx.id("supplier");
    const name = i < DEMO_SUPPLIERS.length ? DEMO_SUPPLIERS[i] : `${DEMO_SUPPLIERS[i % DEMO_SUPPLIERS.length]} ${i + 1}`;
    const termDays = rng.pick([0, 7, 15, 30]);
    suppliers.push({ id, name, termDays });
    world.supplier.push({
      id,
      restaurantId,
      name,
      contactPerson: personName(ctx),
      phone: demoPhone(4000 + i),
      whatsapp: demoPhone(4000 + i),
      email: `supplier${i + 1}${DEMO_EMAIL_DOMAIN}`,
      city: rng.pick(["Gujrat", "Lahore", "Gujranwala"]),
      country: "Pakistan",
      paymentTermDays: termDays,
      leadTimeDays: rng.int(1, 3),
    });
  }

  const ingredients: IngredientRef[] = [];
  for (let i = 0; i < ctx.counts.ingredients; i++) {
    const seed = DEMO_INGREDIENTS[i % DEMO_INGREDIENTS.length];
    const round = Math.floor(i / DEMO_INGREDIENTS.length);
    const name = round ? `${seed.name} (${["Premium", "Local", "Imported", "Bulk", "Organic"][(round - 1) % 5]})` : seed.name;
    const unit = UNITS[seed.unit as keyof typeof UNITS] ?? UNITS.pcs;
    const id = ctx.id("ingredient");
    const ref: IngredientRef = {
      id,
      name,
      baseUnit: unit.base,
      purchaseUnit: seed.unit === "pcs" ? "pc" : seed.unit,
      unitFactor: unit.factor,
      baseCost: (seed.cost / unit.factor) * (1 + round * 0.06),
      supplierId: suppliers[i % suppliers.length].id,
      locationId: locations[i % locations.length],
    };
    ingredients.push(ref);
    world.ingredient.push({
      id,
      restaurantId,
      categoryId: categoryIds.get(seed.category) ?? null,
      locationId: ref.locationId,
      supplierId: ref.supplierId,
      name,
      sku: `ING-${String(i + 1).padStart(3, "0")}`,
      baseUnit: ref.baseUnit,
      purchaseUnit: ref.purchaseUnit,
    });
  }

  const byName = new Map(ingredients.map((i) => [i.name, i]));
  for (const dish of (ctx.shared.dishes ?? []) as DishRef[]) {
    const lines = [...recipeFor(dish.name)].filter(([name]) => byName.has(name));
    const recipeId = ctx.id("recipe");
    world.recipe.push({ id: recipeId, restaurantId, name: dish.name, menuItemId: dish.id });
    for (const [name, quantity] of lines) {
      const ingredient = byName.get(name)!;
      world.recipeLine.push({ id: ctx.id("recipeline"), recipeId, ingredientId: ingredient.id, quantity, unit: ingredient.baseUnit });
    }
    // An add-on has its own recipe, so choosing it uses more stock.
    for (const modifier of dish.modifiers) {
      const extra = byName.get(modifier.name === "Extra Cheese" ? "Cheddar Cheese" : "Mayonnaise");
      if (!extra) continue;
      const id = ctx.id("recipe");
      world.recipe.push({ id, restaurantId, name: `${dish.name} + ${modifier.name}`, menuItemId: dish.id, modifierName: modifier.name });
      world.recipeLine.push({ id: ctx.id("recipeline"), recipeId: id, ingredientId: extra.id, quantity: 20, unit: extra.baseUnit });
    }
  }

  ctx.shared.ingredients = ingredients;
  ctx.shared.suppliers = suppliers;
}
