import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError, ConflictError } from "@/lib/errors";
import { OptionError, priceDish } from "@/lib/pos/pricing";

export interface CartLine {
  menuItemId?: string | null;
  comboDealId?: string | null;
  quantity: number;
  variantId?: string | null;
  modifierIds?: string[];
  notes?: string | null;
}

export interface PricedLine {
  menuItemId?: string;
  comboDealId?: string;
  kitchenStationId?: string | null;
  nameSnapshot: string;
  unitPrice: number;
  quantity: number;
  notes: string | null;
  selectedVariant?: { id: string; name: string; priceDelta: number };
  selectedModifiers?: { id: string; name: string; priceDelta: number }[];
}

/** Turns cart choices into order lines priced from the menu. Prices sent by a browser are never used. */
export async function priceItems(db: Prisma.TransactionClient, restaurantId: string, items: CartLine[]) {
  const [dishes, combos] = await Promise.all([
    db.menuItem.findMany({
      where: { restaurantId, id: { in: items.flatMap((i) => i.menuItemId ?? []) } },
      include: { variants: true, modifiers: true },
    }),
    db.comboDeal.findMany({
      where: { restaurantId, id: { in: items.flatMap((i) => i.comboDealId ?? []) }, isActive: true },
      include: { items: { select: { menuItem: { select: { name: true, isAvailable: true } } } } },
    }),
  ]);
  const now = new Date();

  return items.map((item): PricedLine => {
    const line = { quantity: item.quantity, notes: item.notes || null };
    if (item.comboDealId) {
      const combo = combos.find((c) => c.id === item.comboDealId);
      if (!combo || (combo.validFrom && combo.validFrom > now) || (combo.validUntil && combo.validUntil < now)) {
        throw new ConflictError("A combo in the cart is no longer on offer.");
      }
      const missing = combo.items.find((part) => !part.menuItem.isAvailable);
      if (missing) throw new ConflictError(`${combo.name} is unavailable: ${missing.menuItem.name} is sold out.`);
      return { ...line, comboDealId: combo.id, nameSnapshot: combo.name, unitPrice: Number(combo.comboPrice) };
    }

    const dish = dishes.find((d) => d.id === item.menuItemId);
    if (!dish) throw new ConflictError("A dish in the cart is no longer on the menu.");
    if (!dish.isAvailable) throw new ConflictError(`${dish.name} is sold out.`);
    try {
      const priced = priceDish(
        {
          name: dish.name,
          basePrice: Number(dish.basePrice),
          variants: dish.variants.map((v) => ({ ...v, priceDelta: Number(v.priceDelta) })),
          modifiers: dish.modifiers.map((m) => ({ ...m, priceDelta: Number(m.priceDelta) })),
        },
        item.variantId ?? dish.variants.find((v) => v.isDefault)?.id,
        item.modifierIds,
      );
      return {
        ...line,
        menuItemId: dish.id,
        kitchenStationId: dish.kitchenStationId,
        nameSnapshot: dish.name,
        unitPrice: priced.unitPrice,
        selectedVariant: priced.variant ?? undefined,
        selectedModifiers: priced.modifiers.length ? priced.modifiers : undefined,
      };
    } catch (error) {
      if (error instanceof OptionError) throw new AppError(error.message, 400, "INVALID_OPTIONS");
      throw error;
    }
  });
}
