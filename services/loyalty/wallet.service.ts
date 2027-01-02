import "server-only";
import { randomUUID } from "node:crypto";
import { linkedForRewards, type Linked } from "@/services/organization/people.service";
import { post, type Tx } from "./ledger.service";

interface Share extends Linked { points: number }
export interface Wallet {
  /** This customer first, then the same person in the branches that share points. */
  ids: string[];
  others: Share[];
  /** Points kept in other branches that can be used here. */
  elsewhere: number;
}

/** What each person holds in other branches of a shared program. */
export async function walletsOf(db: Tx, customerIds: string[]): Promise<Map<string, Wallet>> {
  const links = await linkedForRewards(db, customerIds);
  const linked = [...links.values()].flat().map((l) => l.customerId);
  const rows = linked.length
    ? await db.customer.findMany({ where: { id: { in: linked } }, select: { id: true, loyaltyPoints: true, membership: { select: { status: true } } } })
    : [];
  const held = new Map(rows.map((r) => [r.id, r.membership && r.membership.status !== "ACTIVE" ? null : r.loyaltyPoints]));
  return new Map(customerIds.map((id) => {
    // A membership paused in one branch keeps its points there.
    const others = (links.get(id) ?? []).flatMap((l) => (held.get(l.customerId) == null ? [] : [{ ...l, points: held.get(l.customerId)! }]));
    return [id, { ids: [id, ...others.map((o) => o.customerId)], others, elsewhere: others.reduce((sum, o) => sum + o.points, 0) }];
  }));
}

export const walletOf = async (db: Tx, customerId: string) => (await walletsOf(db, [customerId])).get(customerId)!;

/** Vouchers a person may use here: this branch's own, and those head office gave them anywhere. */
export const usableVouchers = (customerId: string, wallet: Wallet) =>
  ({ OR: [{ customerId }, ...(wallet.others.length ? [{ customerId: { in: wallet.ids }, source: "ORGANIZATION" }] : [])] });

/** Holds every record of a person, always in the same order, so two branches never wait for each other. */
export async function lockWallet(tx: Tx, customerId: string): Promise<Wallet> {
  const { ids } = await walletOf(tx, customerId);
  await tx.$queryRaw`SELECT id FROM "Customer" WHERE id = ANY(${ids}::text[]) ORDER BY id FOR UPDATE`;
  return walletOf(tx, customerId);
}

/**
 * Brings what somebody is about to spend into this branch. Every record of the person is held until the
 * transaction ends, so the same points or voucher cannot be spent in two branches at once.
 */
export async function gather(tx: Tx, restaurantId: string, customerId: string, want: { points?: number; voucherIds?: string[] }) {
  if (!(await walletOf(tx, customerId)).others.length) return;
  const [wallet, own] = [await lockWallet(tx, customerId), await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { loyaltyPoints: true } })];

  let missing = (want.points ?? 0) - own.loyaltyPoints;
  // Nothing moves when it would not be enough anyway.
  if (missing > 0 && missing <= wallet.elsewhere) {
    for (const other of [...wallet.others].sort((a, b) => b.points - a.points)) {
      const points = Math.min(missing, other.points);
      if (points <= 0) break;
      const id = randomUUID();
      const left = await post(tx, { restaurantId: other.restaurantId, customerId: other.customerId, type: "MOVED", points: -points, key: `move:${id}`, reason: "Used in another branch", source: { type: "BRANCH", id: restaurantId } });
      await post(tx, { restaurantId, customerId, type: "MOVED", points, key: `move:${id}`, reason: `From ${other.branch}`, source: { type: "BRANCH", id: other.restaurantId }, expiresAt: left?.expiresAt ?? null });
      missing -= points;
    }
  }
  if (want.voucherIds?.length) {
    await tx.voucher.updateMany({
      where: { id: { in: want.voucherIds }, customerId: { in: wallet.others.map((o) => o.customerId) }, source: "ORGANIZATION", status: "ACTIVE" },
      data: { restaurantId, customerId },
    });
  }
}
