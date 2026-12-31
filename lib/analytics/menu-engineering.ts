import { percent, roundMoney } from "@/lib/finance/money";
import { total } from "./sums";

export const QUADRANTS = {
  STAR: { label: "Star", meaning: "Sells well and earns well", advice: "Keep the quality steady and give it a good place on the menu." },
  PLOWHORSE: { label: "Plowhorse", meaning: "Sells well but earns little", advice: "Look at the portion, the ingredient cost or a small price rise." },
  PUZZLE: { label: "Puzzle", meaning: "Earns well but sells little", advice: "Show it better: a photo, a combo or a waiter's suggestion." },
  DOG: { label: "Dog", meaning: "Sells little and earns little", advice: "Review the recipe or the price before deciding whether to keep it." },
} as const;
export type Quadrant = keyof typeof QUADRANTS;

export const UNCLASSIFIED = {
  NO_COST: "The recipe or an ingredient price is missing",
  NEW: "Too new to judge",
  UNAVAILABLE: "Not on sale now",
  FEW_SALES: "Too few sales in this group to judge",
} as const;
export type Unclassified = keyof typeof UNCLASSIFIED;

export interface MenuDish {
  id: string;
  group: string;
  quantity: number;
  /** Price really received per portion, after discounts and refunds. Falls back to the menu price when nothing was sold. */
  price: number;
  /** Ingredients and packaging for one portion. Null when it is not known. */
  cost: number | null;
  daysOnMenu: number;
  available: boolean;
}

export interface MenuRules {
  /** Popular means at least this share of an even split. 70% is the usual choice. */
  popularity: number;
  /** Portions a group must sell before its dishes are compared. */
  minGroupSales: number;
  newDays: number;
  byCategory: boolean;
}
export const MENU_RULES: MenuRules = { popularity: 70, minGroupSales: 30, newDays: 14, byCategory: false };

export interface Thresholds { group: string; share: number; contribution: number; dishes: number; quantity: number }

/** Sorts dishes into the four groups of menu engineering, by popularity and by what one portion earns. */
export function engineerMenu<T extends MenuDish>(dishes: readonly T[], rules: MenuRules = MENU_RULES) {
  const groupOf = (dish: MenuDish) => (rules.byCategory ? dish.group : "Whole menu");
  const thresholds = new Map<string, Thresholds>();
  const compared = (dish: MenuDish) => dish.cost !== null && dish.available && (dish.daysOnMenu >= rules.newDays);
  for (const [group, all] of Map.groupBy(dishes, groupOf)) {
    const list = all.filter(compared);
    const quantity = total(list.map((d) => d.quantity));
    thresholds.set(group, {
      group, dishes: list.length, quantity,
      share: list.length ? roundMoney((100 / list.length) * (rules.popularity / 100)) : 0,
      contribution: quantity ? roundMoney(total(list.map((d) => (d.price - d.cost!) * d.quantity)) / quantity) : 0,
    });
  }

  const rows = dishes.map((dish) => {
    const limit = thresholds.get(groupOf(dish))!;
    const contribution = dish.cost === null ? null : roundMoney(dish.price - dish.cost);
    const share = compared(dish) ? percent(dish.quantity, limit.quantity) ?? 0 : null;
    const reason: Unclassified | null =
      dish.cost === null ? "NO_COST" : !dish.available ? "UNAVAILABLE" : dish.daysOnMenu < rules.newDays ? "NEW" : limit.quantity < rules.minGroupSales || limit.dishes < 2 ? "FEW_SALES" : null;
    const popular = share !== null && share >= limit.share;
    const rich = contribution !== null && contribution >= limit.contribution;
    const quadrant: Quadrant | null = reason ? null : popular ? (rich ? "STAR" : "PLOWHORSE") : rich ? "PUZZLE" : "DOG";
    return { ...dish, contribution, totalContribution: contribution === null ? null : roundMoney(contribution * dish.quantity), margin: contribution === null ? null : percent(contribution, dish.price), share, quadrant, reason };
  });
  return { rows, thresholds: [...thresholds.values()] };
}
