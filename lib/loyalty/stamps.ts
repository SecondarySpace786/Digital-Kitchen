export interface CardRules {
  mode: "QUANTITY" | "VISIT";
  target: number;
  productIds: string[];
  categoryIds: string[];
  minOrder: number;
  validDays: number | null;
  repeatable: boolean;
}

export interface StampLine {
  menuItemId: string | null;
  categoryId: string | null;
  quantity: number;
  unitPrice: number;
}

/** Stamps one order is worth. Free dishes never count towards the next free dish. */
export function stampsFor(card: CardRules, lines: StampLine[], spent: number): number {
  if (spent < card.minOrder) return 0;
  const open = !card.productIds.length && !card.categoryIds.length;
  const count = lines
    .filter((l) => l.unitPrice > 0 && (open || card.productIds.includes(l.menuItemId ?? "") || card.categoryIds.includes(l.categoryId ?? "")))
    .reduce((sum, l) => sum + l.quantity, 0);
  return card.mode === "VISIT" ? Math.min(1, count) : count;
}

export interface CardProgress {
  completed: number;
  current: number;
  target: number;
  expiresAt: Date | null;
  finished: boolean;
}

/** Replays a customer's stamps in order, so the answer is the same however often it is asked. */
export function cardProgress(card: CardRules, events: { stamps: number; at: Date }[], now: Date): CardProgress {
  const life = card.validDays === null ? Infinity : card.validDays * 86_400_000;
  let completed = 0;
  let current = 0;
  let started: number | null = null;
  for (const event of [...events].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (event.stamps <= 0 || (!card.repeatable && completed)) continue;
    const at = event.at.getTime();
    if (started !== null && at - started > life) [current, started] = [0, null];
    started ??= at;
    current += event.stamps;
    if (current < card.target) continue;
    const cards = card.repeatable ? Math.floor(current / card.target) : 1;
    completed += cards;
    current = card.repeatable ? current - cards * card.target : 0;
    started = current ? at : null;
  }
  if (started !== null && now.getTime() - started > life) [current, started] = [0, null];
  const finished = !card.repeatable && completed > 0;
  return { completed, current: finished ? card.target : current, target: card.target, finished, expiresAt: started !== null && life !== Infinity ? new Date(started + life) : null };
}
