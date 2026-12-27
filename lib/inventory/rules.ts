import type { OrderItemStatus, OrderStatus, OrderStockState } from "@prisma/client";
import { round } from "./units";

export type StockTarget = "NONE" | "RESERVED" | "CONSUMED";

export function targetState(order: OrderStatus, item: OrderItemStatus, deductOnApproval: boolean): StockTarget {
  if (order === "CANCELLED" || order === "PENDING_APPROVAL") return "NONE";
  const cooked = item === "PREPARING" || item === "READY" || item === "SERVED";
  const finished = order === "READY" || order === "SERVED" || order === "COMPLETED";
  return cooked || finished || deductOnApproval ? "CONSUMED" : "RESERVED";
}

export function nextStep(current: OrderStockState | undefined, target: StockTarget) {
  if (current === "CONSUMED") return null;
  if (target === "CONSUMED") return "consume";
  if (current === "RESERVED") return target === "NONE" ? "release" : null;
  return target === "RESERVED" ? "reserve" : null;
}

export interface RecipeRule {
  menuItemId: string | null;
  variantName: string;
  modifierName: string;
  wastagePercent: number;
  lines: { ingredientId: string; quantity: number }[];
}

export interface Dish {
  menuItemId?: string | null;
  comboDealId?: string | null;
  quantity: number;
  variantName?: string | null;
  modifierNames: string[];
}

export type Combos = Record<string, { menuItemId: string; quantity: number }[]>;

/** Base-unit quantity of every ingredient one order line uses. */
export function requirementFor(dish: Dish, recipes: RecipeRule[], combos: Combos): Map<string, number> {
  const need = new Map<string, number>();
  const add = (menuItemId: string, variant: string, modifiers: string[], servingCount: number) => {
    const own = recipes.filter((r) => r.menuItemId === menuItemId);
    const main =
      own.find((r) => !r.modifierName && r.variantName === variant) ??
      own.find((r) => !r.modifierName && !r.variantName);
    const extras = modifiers.map((name) => own.find((r) => r.modifierName === name));
    for (const recipe of [main, ...extras]) {
      for (const line of recipe?.lines ?? []) {
        const quantity = line.quantity * (1 + recipe!.wastagePercent / 100) * servingCount;
        need.set(line.ingredientId, round((need.get(line.ingredientId) ?? 0) + quantity));
      }
    }
  };

  // A combo deducts through its dishes only, so nothing is counted twice.
  if (dish.comboDealId) {
    for (const part of combos[dish.comboDealId] ?? []) add(part.menuItemId, "", [], part.quantity * dish.quantity);
  } else if (dish.menuItemId) {
    add(dish.menuItemId, dish.variantName ?? "", dish.modifierNames, dish.quantity);
  }
  return need;
}

/** Null when the dish has no recipe, so nothing limits it. */
export function servings(need: Map<string, number>, available: Map<string, number>) {
  let result: { count: number; limitedBy: string } | null = null;
  for (const [ingredientId, quantity] of need) {
    if (quantity <= 0) continue;
    const count = Math.max(0, Math.floor(round((available.get(ingredientId) ?? 0) / quantity, 6)));
    if (!result || count < result.count) result = { count, limitedBy: ingredientId };
  }
  return result;
}

export interface BatchStock {
  id: string;
  remaining: number;
  expiresAt: Date | null;
  receivedAt: Date;
}

const startOfDay = (date: Date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

export const isExpired = (expiresAt: Date | null, now: Date) => !!expiresAt && startOfDay(expiresAt) < startOfDay(now);

export function expiryStatus(expiresAt: Date | null, now: Date, warningDays: number) {
  if (!expiresAt) return "FRESH" as const;
  const days = (startOfDay(expiresAt) - startOfDay(now)) / 86_400_000;
  if (days < 0) return "EXPIRED" as const;
  if (days === 0) return "TODAY" as const;
  return days <= warningDays ? ("SOON" as const) : ("FRESH" as const);
}

/** First expired, first out; undated batches follow, oldest first. */
export function allocate(batches: BatchStock[], quantity: number, now: Date) {
  const usable = batches
    .filter((b) => b.remaining > 0 && !isExpired(b.expiresAt, now))
    .sort(
      (a, b) =>
        (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity) ||
        a.receivedAt.getTime() - b.receivedAt.getTime()
    );
  const picks: { id: string; quantity: number }[] = [];
  let left = quantity;
  for (const batch of usable) {
    if (left <= 0) break;
    const taken = Math.min(batch.remaining, left);
    picks.push({ id: batch.id, quantity: taken });
    left = round(left - taken);
  }
  return { picks, shortage: Math.max(left, 0) };
}

/** `graph` maps each prepared ingredient to the ingredients it is made from. */
export function createsCycle(output: string, inputs: string[], graph: Map<string, string[]>): boolean {
  const seen = new Set<string>();
  const queue = [...inputs];
  while (queue.length) {
    const next = queue.pop()!;
    if (next === output) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    queue.push(...(graph.get(next) ?? []));
  }
  return false;
}

export function suggestReorder(input: {
  available: number;
  minimum: number;
  reorderLevel: number;
  maximum: number;
  reorderQuantity: number;
  pending: number;
  dailyUsage: number;
  leadTimeDays: number;
}) {
  const { available, dailyUsage, leadTimeDays, pending } = input;
  const trigger = Math.max(input.reorderLevel, input.minimum, dailyUsage * leadTimeDays);
  if (trigger <= 0 || available + pending > trigger) return null;
  // Without a configured ceiling, aim for a week of use or twice the trigger.
  const desired = input.maximum || Math.max(trigger * 2, dailyUsage * (leadTimeDays + 7));
  const quantity = input.reorderQuantity || round(desired - available - pending);
  if (quantity <= 0) return null;
  return {
    quantity,
    daysLeft: dailyUsage > 0 ? round(Math.max(available, 0) / dailyUsage, 1) : null,
    estimated: dailyUsage > 0,
  };
}
