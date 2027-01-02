import { round } from "@/lib/inventory/units";

export interface StockLine {
  id: string; branchId: string; name: string; sku: string | null; unit: string;
  onHand: number; expired: number; nearExpiry: number; reserved: number; value: number; unitCost: number;
  minimum: number; reorder: number; maximum: number; dailyUsage: number; lastUsed: Date | null;
}

export type StockState = "OUT" | "LOW" | "OVER" | "FINE";
/** What can still be promised to somebody. */
export const freeOf = (l: Pick<StockLine, "onHand" | "expired" | "reserved">) => round(l.onHand - l.expired - l.reserved);
export function stockState(l: StockLine): StockState {
  const free = freeOf(l);
  const trigger = Math.max(l.minimum, l.reorder);
  if (free <= 0) return trigger > 0 || l.dailyUsage > 0 ? "OUT" : "FINE";
  if (trigger > 0 && free <= trigger) return "LOW";
  return l.maximum > 0 && l.onHand > l.maximum ? "OVER" : "FINE";
}
const DEAD_DAYS = 30;
export const isDead = (l: StockLine, now = new Date()) => l.onHand > 0 && (!l.lastUsed || now.getTime() - l.lastUsed.getTime() > DEAD_DAYS * 86_400_000);

/** Brings the same ingredient of several branches together: by the link made when it was shared, or by name and unit. */
export function groupStock<T extends StockLine>(lines: readonly T[], links: readonly { sourceId: string; targetId: string }[]): T[][] {
  const parent = new Map<string, string>(lines.map((l) => [l.id, l.id]));
  const root = (id: string): string => { const up = parent.get(id)!; if (up === id) return id; const top = root(up); parent.set(id, top); return top; };
  const join = (a: string, b: string) => { if (parent.has(a) && parent.has(b)) parent.set(root(b), root(a)); };
  links.forEach((l) => join(l.sourceId, l.targetId));
  const byName = new Map<string, string>();
  for (const line of lines) {
    const key = `${line.unit}|${line.name.trim().toLowerCase()}`;
    if (byName.has(key)) join(byName.get(key)!, line.id); else byName.set(key, line.id);
  }
  return [...Map.groupBy(lines, (l) => root(l.id)).values()];
}

export interface Suggestion { fromId: string; fromIngredientId: string; toId: string; name: string; unit: string; quantity: number; why: string }

/**
 * Who could help a branch that runs short: the one that keeps enough for itself afterwards, warehouses first, then the fullest.
 * It only suggests. Somebody still asks for the transfer and somebody else approves it.
 */
export function suggestTransfers(groups: readonly StockLine[][], isWarehouse: (branchId: string) => boolean): Suggestion[] {
  const result: Suggestion[] = [];
  for (const group of groups) {
    const spare = new Map(group.map((l) => [l.id, Math.max(0, round(freeOf(l) - Math.max(l.minimum, l.reorder, l.dailyUsage * 3)))]));
    for (const need of group.filter((l) => ["OUT", "LOW"].includes(stockState(l))).sort((a, b) => freeOf(a) - freeOf(b))) {
      const wanted = round((need.maximum || Math.max(need.minimum, need.reorder, need.dailyUsage * 3) * 2) - freeOf(need));
      const giver = group.filter((l) => l.branchId !== need.branchId && spare.get(l.id)! > 0)
        .sort((a, b) => Number(isWarehouse(b.branchId)) - Number(isWarehouse(a.branchId)) || spare.get(b.id)! - spare.get(a.id)!)[0];
      if (!giver || wanted <= 0) continue;
      const quantity = Math.min(wanted, spare.get(giver.id)!);
      spare.set(giver.id, round(spare.get(giver.id)! - quantity));
      result.push({ fromId: giver.branchId, fromIngredientId: giver.id, toId: need.branchId, name: need.name, unit: need.unit, quantity, why: stockState(need) === "OUT" ? "Nothing left" : "Running low" });
    }
  }
  return result;
}
