import { DEMO_DISH_SEEDS, DEMO_MENU_CATEGORIES } from "../seed-data";
import type { GeneratorContext } from "../context";
import { money } from "../context";

export interface DishRef {
  id: string;
  name: string;
  price: number;
  category: string;
  stationId: string | null;
  prepMinutes: number;
  variants: { id: string; name: string; priceDelta: number }[];
  modifiers: { id: string; groupName: string; name: string; priceDelta: number }[];
}

export interface ComboRef {
  id: string;
  name: string;
  price: number;
  dishIds: string[];
}

const EDITIONS = ["Special", "Family", "Chef's", "Royal"];
const VEGETARIAN = /daal|paneer|naan|roti|margherita|fries|mozzarella|chai|coffee|shake|margarita|lemonade|soda|tea|water|drink|cake|brownie|kheer|jamun|scoop|kulfa|sundae|chocolate|cappuccino|latte|puri|omelette|pancake|toast|chana/i;

export function menu(ctx: GeneratorContext) {
  const { world, rng, restaurantId } = ctx;
  const categoryIds = new Map<string, string>();
  DEMO_MENU_CATEGORIES.forEach((name, sortOrder) => {
    const id = ctx.id("menucat");
    categoryIds.set(name, id);
    world.menuCategory.push({ id, restaurantId, name, sortOrder });
  });
  const stationIds = new Map(world.kitchenStation.map((s) => [s.code, s.id!]));

  const dishes: DishRef[] = [];
  const singles = DEMO_DISH_SEEDS.filter((d) => d.category !== "Special Deals");
  for (let i = 0; i < ctx.counts.menuItems; i++) {
    const seed = singles[i % singles.length];
    const round = Math.floor(i / singles.length);
    const name = round ? `${EDITIONS[(round - 1) % EDITIONS.length]} ${seed.name}` : seed.name;
    const price = seed.price + round * 100;
    const id = ctx.id("dish");
    const stationId = stationIds.get(seed.stationCode) ?? null;
    const image = `/demo/${slugOf(seed.category)}.svg`;
    world.menuItem.push({
      id,
      restaurantId,
      categoryId: categoryIds.get(seed.category)!,
      kitchenStationId: stationId,
      name,
      description: seed.description,
      basePrice: price,
      imageUrl: image,
      spiceLevel: seed.spice,
      prepTimeMinutes: seed.prepMinutes,
      isVegetarian: VEGETARIAN.test(seed.name),
      isAvailable: !rng.chance(0.04),
      isFeatured: !!seed.isFeatured || i % 17 === 0,
      sortOrder: i,
    });

    const dish: DishRef = { id, name, price, category: seed.category, stationId, prepMinutes: seed.prepMinutes, variants: [], modifiers: [] };
    if (["Burgers", "Pizza", "Chinese", "Cold Drinks", "Rice"].includes(seed.category)) {
      for (const [index, [label, share]] of ([["Regular", 0], ["Large", 0.3]] as const).entries()) {
        const variant = { id: ctx.id("variant"), name: label, priceDelta: money(Math.round((price * share) / 10) * 10) };
        dish.variants.push(variant);
        world.menuItemVariant.push({ ...variant, menuItemId: id, isDefault: index === 0, sortOrder: index });
      }
    }
    if (["Burgers", "Pizza", "Sandwiches", "Fast Food", "BBQ"].includes(seed.category)) {
      for (const [index, [label, priceDelta]] of ([["Extra Cheese", 120], ["Extra Sauce", 60]] as const).entries()) {
        const modifier = { id: ctx.id("modifier"), groupName: "Extra toppings", name: label, priceDelta };
        dish.modifiers.push(modifier);
        world.menuItemModifier.push({ ...modifier, menuItemId: id, sortOrder: index, maxSelect: 2 });
      }
    }
    dishes.push(dish);
  }

  const deals = DEMO_DISH_SEEDS.filter((d) => d.category === "Special Deals");
  const combos: ComboRef[] = [];
  for (let i = 0; i < 15; i++) {
    const parts = rng.pickMany(dishes, 2 + (i % 2));
    const original = parts.reduce((sum, d) => sum + d.price, 0);
    const price = Math.round((original * 0.85) / 10) * 10;
    const id = ctx.id("combo");
    const name = deals[i]?.name ?? `Value Deal ${i + 1}`;
    world.comboDeal.push({
      id,
      restaurantId,
      name,
      description: parts.map((p) => p.name).join(" + "),
      originalPrice: original,
      comboPrice: price,
      badgeText: "Save 15%",
      imageUrl: "/demo/special-deals.svg",
    });
    for (const part of parts) world.comboDealItem.push({ id: ctx.id("comboitem"), comboDealId: id, menuItemId: part.id, quantity: 1 });
    combos.push({ id, name, price, dishIds: parts.map((p) => p.id) });
  }

  ctx.shared.dishes = dishes;
  ctx.shared.combos = combos;
}

export const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, "-");
