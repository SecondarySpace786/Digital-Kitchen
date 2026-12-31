import "server-only";
import type { TargetMetricKey } from "@/lib/analytics/targets";
import { summarizeDeliveries } from "@/lib/delivery/stats";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { deliveryFacts } from "@/services/delivery/analytics.service";
import { deliveryReady } from "@/services/delivery/ready";
import { profitOf } from "./books.service";
import { customerRows, guestRating, summarizeCustomers } from "./customers.service";
import { salesRows, type Range } from "./facts.service";
import { kitchenFacts } from "./sheets/operations";

const once = <T>(make: () => Promise<T>) => { let made: Promise<T> | undefined; return () => (made ??= make()); };

/** The figures a goal can be set for. Each one is read at most once, and only when it is asked for. */
export function measuresOf(restaurantId: string, range: Range, timeZone: string) {
  const sales = once(async () => { const rows = await salesRows(restaurantId, range, timeZone); return { net: sumMoney(rows.map((r) => r.net)), orders: rows.reduce((s, r) => s + r.orders, 0) }; });
  const profit = once(async () => (await profitOf(restaurantId, range, timeZone)).pnl);
  const kitchen = once(() => kitchenFacts(restaurantId, range));
  const delivery = once(async () => ((await deliveryReady()) ? summarizeDeliveries(await deliveryFacts(restaurantId, range)) : null));
  const customers = once(async () => summarizeCustomers(await customerRows(restaurantId, range)));
  const rating = once(() => guestRating(restaurantId, range));
  const waste = once(async () => {
    const [row] = await prisma.$queryRaw<{ waste: number | null; used: number | null }[]>`
      SELECT -SUM(SIGN(quantity) * cost) FILTER (WHERE type = 'WASTAGE')::float8 AS waste, -SUM(SIGN(quantity) * cost) FILTER (WHERE type = 'CONSUMPTION')::float8 AS used
      FROM "StockMovement" WHERE "restaurantId" = ${restaurantId} AND "createdAt" >= ${range.start} AND "createdAt" < ${range.end}`;
    return { waste: roundMoney(row.waste ?? 0), used: roundMoney(row.used ?? 0) };
  });
  const read: Record<TargetMetricKey, () => Promise<number | null>> = {
    NET_SALES: async () => (await sales()).net,
    ORDERS: async () => (await sales()).orders,
    AVERAGE_ORDER: async () => { const s = await sales(); return s.orders ? roundMoney(s.net / s.orders) : null; },
    OPERATING_PROFIT: async () => (await profit()).operatingProfit,
    FOOD_COST: async () => { const p = await profit(); return p.cogs ? p.foodCostPercent : null; },
    RETENTION: async () => (await customers()).repeatRate,
    WASTAGE: async () => (await waste()).waste,
    PREPARATION: async () => { const k = await kitchen(); return k.average === null ? null : Math.round(k.average * 10) / 10; },
    DELIVERY_ON_TIME: async () => (await delivery())?.onTime ?? null,
    SATISFACTION: async () => (await rating()).rating,
  };
  return { read, sales, profit, kitchen, delivery, customers, rating, waste, onTime: async () => { const k = await kitchen(); return percent(k.onTime, k.timed); } };
}
export type Measures = ReturnType<typeof measuresOf>;
