import type { EntryType } from "@/lib/loyalty/program";
import type { GeneratorContext } from "./context";

interface Move {
  type: EntryType;
  points: number;
  key: string;
  reason: string;
  at: Date;
  orderId?: string | null;
  source?: { type: string; id: string };
  expiresAt?: Date | null;
  actorName?: string;
  /** Points moving between "held" and "used" keep their place in the expiry order. */
  internal?: boolean;
  upToBalance?: boolean;
}

/** One demo customer's points, written with the same rules as the live ledger so the history always adds up. */
export class PointsBook {
  balance = 0;
  private lots: { row: { remaining?: number }; key: string; expiresAt: Date | null }[] = [];
  private last = 0;

  constructor(private ctx: GeneratorContext, private customerId: string) {}

  post(move: Move) {
    if (move.type !== "EXPIRED") this.expire(move.at);
    const { world, restaurantId } = this.ctx;
    const points = move.upToBalance ? Math.max(move.points, -this.balance) : move.points;
    if (this.balance + points < 0) throw new Error(`Demo points below zero: ${move.reason}`);
    const before = this.balance;
    this.balance += points;
    const expiresAt = points < 0 && !move.internal ? this.take(-points) : (move.expiresAt ?? null);
    this.last = Math.max(move.at.getTime(), this.last + 1);
    const base = { id: this.ctx.id("loyalty"), restaurantId, customerId: this.customerId, orderId: move.orderId ?? null, createdAt: new Date(this.last) };
    world.loyaltyTransaction.push({ ...base, pointsDelta: points, reason: move.reason });
    const row = {
      ...base, id: this.ctx.id("entry"), transactionId: base.id, type: move.type, key: move.key, balanceBefore: before, balanceAfter: this.balance,
      remaining: points > 0 && !move.internal ? points : 0, expiresAt, sourceType: move.source?.type ?? null, sourceId: move.source?.id ?? null, actorName: move.actorName ?? "System",
    };
    world.loyaltyEntry.push(row);
    if (row.remaining) this.lots.push({ row, key: row.id, expiresAt });
  }

  expire(now: Date) {
    for (const lot of this.lots.filter((l) => l.row.remaining && l.expiresAt && l.expiresAt <= now)) {
      const points = lot.row.remaining!;
      this.post({ type: "EXPIRED", points: -points, key: `expire:${lot.key}:${points}`, reason: "Points expired", at: lot.expiresAt! });
    }
  }

  private take(points: number): Date | null {
    const order = [...this.lots].sort((a, b) => (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity));
    let latest: Date | null = null;
    for (const lot of order) {
      if (!points) break;
      const taken = Math.min(points, lot.row.remaining!);
      if (!taken) continue;
      lot.row.remaining! -= taken;
      points -= taken;
      latest = lot.expiresAt;
    }
    return latest;
  }
}
