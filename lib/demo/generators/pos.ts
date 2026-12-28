import { money, type GeneratorContext } from "../context";

const HOLDS = ["Waiting for friends", "Phone order, collecting at 8", "Deciding on dessert", "Gone to get cash"];

/** Counter settings and a few saved carts built from the generated menu. */
export function pos(ctx: GeneratorContext) {
  const { world, restaurantId, rng, now } = ctx;
  world.posSettings.push({ id: `${restaurantId}_pos`, restaurantId, maxDiscountPercent: 10 });
  const plain = world.menuItem.filter(
    (dish) =>
      dish.isAvailable !== false &&
      !world.menuItemVariant.some((v) => v.menuItemId === dish.id) &&
      !world.menuItemModifier.some((m) => m.menuItemId === dish.id),
  );
  if (!plain.length) return;

  HOLDS.forEach((reference, index) => {
    const dishes = [rng.pick(plain), rng.pick(plain)];
    const items = dishes.map((dish) => ({ menuItemId: dish.id!, modifierIds: [], quantity: rng.int(1, 3) }));
    world.posHeldOrder.push({
      id: ctx.id("hold"),
      restaurantId,
      reference: `${reference} (demo)`,
      total: money(items.reduce((sum, item, i) => sum + Number(dishes[i].basePrice) * item.quantity, 0)),
      createdByName: "Demo Cashier",
      createdAt: new Date(now.getTime() - (index + 1) * 7 * 60_000),
      payload: {
        orderType: "TAKEAWAY", guestName: "Walk-in", guestEmail: "", deliveryPhone: "", deliveryAddress: "",
        redeemReward: false, notes: "", items,
      },
    });
  });
}
