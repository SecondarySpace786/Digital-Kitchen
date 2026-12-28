import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";

export interface Tender<Method = string> {
  method: Method;
  amount: number;
  label?: string | null;
}

export interface Due {
  orderId: string;
  due: number;
}

export class OverpaymentError extends Error {}

/** Spreads the money over the bills in order. Less than the total leaves a balance; more is refused. */
export function allocateTenders<Method>(bills: Due[], tenders: Tender<Method>[]) {
  const owed = sumMoney(bills.map((b) => b.due));
  const offered = sumMoney(tenders.map((t) => t.amount));
  if (toMinor(offered) > toMinor(owed)) throw new OverpaymentError(`Only ${owed} is due.`);

  const open = bills.map((b) => ({ orderId: b.orderId, left: toMinor(b.due) }));
  return tenders.flatMap((tender) => {
    let money = toMinor(tender.amount);
    return open.flatMap((bill) => {
      const used = Math.min(money, bill.left);
      if (used <= 0) return [];
      money -= used;
      bill.left -= used;
      return [{ orderId: bill.orderId, method: tender.method, label: tender.label ?? null, amount: fromMinor(used) }];
    });
  });
}

/** Equal shares that add up to the exact total; the last one absorbs the rounding. */
export function splitEqually(total: number, parts: number): number[] {
  const count = Math.max(1, Math.floor(parts));
  const cents = toMinor(total);
  const share = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => fromMinor(i === count - 1 ? cents - share * (count - 1) : share));
}

export const changeDue = (cashReceived: number, cashOwed: number) =>
  fromMinor(Math.max(0, toMinor(cashReceived) - toMinor(cashOwed)));
