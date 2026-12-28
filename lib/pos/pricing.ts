import { sumMoney } from "@/lib/finance/money";

export interface PricedOption {
  id: string;
  name: string;
  priceDelta: number;
}

export interface PricedModifier extends PricedOption {
  groupName: string;
  isRequired: boolean;
  maxSelect: number;
}

export interface PricedDish {
  name: string;
  basePrice: number;
  variants: PricedOption[];
  modifiers: PricedModifier[];
}

/** A rule about the chosen options was broken. The message is safe to show the cashier. */
export class OptionError extends Error {}

/** The single place a dish's price is worked out, so the screen and the server always agree. */
export function priceDish(dish: PricedDish, variantId: string | null | undefined, modifierIds: string[] = []) {
  const variant = dish.variants.find((v) => v.id === variantId) ?? null;
  if (dish.variants.length && !variant) throw new OptionError(`Choose a size for ${dish.name}.`);
  if (variantId && !variant) throw new OptionError(`That size of ${dish.name} is no longer offered.`);

  const wanted = new Set(modifierIds);
  const modifiers = dish.modifiers.filter((m) => wanted.has(m.id));
  if (modifiers.length !== wanted.size) throw new OptionError(`An add-on for ${dish.name} is no longer offered.`);

  for (const groupName of new Set(dish.modifiers.map((m) => m.groupName))) {
    const group = dish.modifiers.filter((m) => m.groupName === groupName);
    const chosen = modifiers.filter((m) => m.groupName === groupName).length;
    if (group.some((m) => m.isRequired) && !chosen) throw new OptionError(`Choose ${groupName} for ${dish.name}.`);
    const limit = Math.max(...group.map((m) => m.maxSelect));
    if (chosen > limit) throw new OptionError(`Choose at most ${limit} from ${groupName}.`);
  }

  return {
    unitPrice: sumMoney([dish.basePrice, variant?.priceDelta ?? 0, ...modifiers.map((m) => m.priceDelta)]),
    variant: variant && { id: variant.id, name: variant.name, priceDelta: variant.priceDelta },
    modifiers: modifiers.map(({ id, groupName, name, priceDelta }) => ({ id, groupName, name, priceDelta })),
  };
}
