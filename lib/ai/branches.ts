import { MEASURES, type MeasureKey } from "@/lib/organization/measures";
import { nearly, normalise } from "./language";
import { meaningOf, type Meaning } from "./vocabulary";

/** A branch this person may ask about. */
export interface Place { id: string; name: string; city: string | null }

/** Answers about branches that are not one figure of the ranking. */
export const BRANCH_VIEWS = ["dishes", "complaints", "costs", "stock", "transfers", "health"] as const;
export type BranchView = (typeof BRANCH_VIEWS)[number];
export type BranchFocus = BranchView | MeasureKey;
export const isBranchFocus = (value: string | undefined): value is BranchFocus => !!value && (Object.hasOwn(MEASURES, value) || (BRANCH_VIEWS as readonly string[]).includes(value));

const BRANCH_WORD = /(?<=^|\s)(branch|branches|branchon|branchen|branchain|brach|braches|outlet|outlets|shakh|shakhen|shakhain|shakhon|warehouse|warehouses|head office|organization|organisation|(?:برانچ|شاخ|شاخی)(?:ز|یں|وں|یز)?)(?=\s|$)/gu;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordIn = (phrase: string) => new RegExp(`(?<=^|\\s)${escape(phrase)}(?=\\s|$)`, "gu");
const words = (text: string) => normalise(text).split(/\s+/).filter((w) => w.length > 2);

export interface FoundBranches { ids: string[]; /** The question without the words that only pointed at branches. */ rest: string }

/**
 * Finds the branches a question is about, or null when it is about the open branch as usual.
 * A full name or a city is enough. One word of a name counts only beside the word "branch", because it may be a dish.
 */
export function branchesIn(text: string, places: readonly Place[], open = false): FoundBranches | null {
  if (places.length < 2) return null;
  let rest = text;
  const ids = new Set<string>();
  const take = (phrase: string, matching: readonly Place[]) => {
    if (!phrase || !wordIn(phrase).test(rest)) return;
    rest = rest.replace(wordIn(phrase), " ");
    matching.forEach((p) => ids.add(p.id));
  };
  for (const place of [...places].sort((a, b) => b.name.length - a.name.length)) take(normalise(place.name), [place]);
  const cities = new Set(places.map((p) => normalise(p.city ?? "")).filter(Boolean));
  for (const city of cities) {
    const near = rest.split(/\s+/).find((w) => w === city || (city.length > 4 && w.length > 4 && nearly(w, city)));
    if (near && !ids.size) take(near, places.filter((p) => normalise(p.city ?? "") === city));
    else if (near) { const more = places.filter((p) => normalise(p.city ?? "") === city && !ids.has(p.id)); take(near, more); }
  }
  const spoken = BRANCH_WORD.test(rest);
  BRANCH_WORD.lastIndex = 0;
  rest = rest.replace(BRANCH_WORD, " ");
  if (spoken || ids.size || open) {
    for (const word of new Set(places.flatMap((p) => words(p.name)))) {
      if (meaningOf(word).unknown.length) take(word, places.filter((p) => words(p.name).includes(word) && ![...ids].some((id) => id === p.id)));
    }
  }
  return spoken || ids.size || open ? { ids: [...ids], rest: rest.replace(/\s+/g, " ").trim() } : null;
}

const RISING = /\b(increas\w*|rising|rise|rose|growing|went up|barh\w*|badh\w*)\b|بڑھ/u;

/** Which figure is compared. Undefined when this is not something the branches are compared by. */
export function branchFocus(m: Meaning, named: boolean): BranchFocus | undefined {
  if (/\btransfers?\b|ٹرانسفر/u.test(m.text) || (m.has("recommend") && m.has("stock"))) return "transfers";
  if (m.has("health") || (/\b(offline|sync\w*|internet|connected|network|hub)\b|آف لائن/u.test(m.text) || (m.has("online") && !m.any("payment", "order", "sale")))) return "health";
  if (m.any("booking", "table", "waitlist", "qr", "tax", "tip", "supplier", "target", "payment", "campaign")) return undefined;
  if (m.has("waste")) return "wastage";
  if (m.has("complaint")) return "complaints";
  if (m.has("review")) return "rating";
  if (m.any("kitchen", "prep")) return "prepTime";
  if (/\bfood cost\b/.test(m.text)) return "foodCost";
  if (m.has("dish") && !m.any("profit", "stock")) return "dishes";
  if (m.has("delivery")) return m.has("sale") ? undefined : m.has("late") || /\bon time\b/.test(m.text) ? "onTime" : "deliveryTime";
  if (m.has("salary") || /\blabou?r\b/.test(m.text)) return "labour";
  if (m.any("expense", "cost")) return RISING.test(m.text) ? "costs" : "expenses";
  if (m.any("profit", "loss")) return m.has("gross") ? "grossProfit" : "netProfit";
  if (m.has("average")) return "average";
  if (m.has("cancel")) return "cancelled";
  if (m.has("refund")) return "refundRate";
  if (m.has("loyalty")) return "points";
  if (m.any("stock", "low", "out", "left") || (named && m.has("buy"))) return "stock";
  if (m.any("staff", "attendance", "duty", "waiter", "cook", "cashier", "manager", "rider")) return m.any("attendance", "duty") ? "attendance" : undefined;
  if (m.has("sale")) return named ? "dishes" : "net";
  if (m.has("customer")) return "retention";
  if (m.has("order")) return "orders";
  return m.any("compare", "best", "worst", "report") || !m.count ? "net" : undefined;
}

/** "Highest" and "slowest" ask for the largest figure. "Best" depends on whether a low figure is the good one. */
export function branchRank(text: string, focus: BranchFocus | undefined): "top" | "bottom" | undefined {
  if (/\b(highest|most|maximum|slowest|largest|biggest|zyada|ziada|zyaada|ziyada)\b|زیادہ/u.test(text)) return "top";
  if (/\b(lowest|least|minimum|fastest|smallest|kam)\b|(?:^|\s)کم(?=\s|$)/u.test(text)) return "bottom";
  const low = !!focus && Object.hasOwn(MEASURES, focus) && "lowerIsBetter" in MEASURES[focus as MeasureKey];
  if (/\b(best|top|behtareen)\b|بہترین/u.test(text)) return low ? "bottom" : "top";
  if (/\b(worst|weakest|kamzor)\b/u.test(text)) return low ? "top" : "bottom";
  return undefined;
}
