import "server-only";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { localDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { IS_SOLD, SOLD_AT } from "@/services/analytics/facts.service";
import type { Window } from "@/services/analytics/context";
import type { OrgActor, OrgBranch } from "../context";
import { clocksOf, type Asked } from "../figures.service";

export interface OrgScope {
  actor: OrgActor;
  /** The branches this tab shows. Warehouses are left out where nothing is sold. */
  branches: OrgBranch[];
  asked: Asked;
  window: Window;
  query: URLSearchParams;
  now: Date;
}

export const sellers = (branches: OrgBranch[]) => branches.filter((b) => b.kind !== "WAREHOUSE");
export const linkTo = (scope: OrgScope, path: string, extra: Record<string, string> = {}) => {
  const params = new URLSearchParams({ ...extra });
  for (const key of ["period", "from", "to", "branches", "city", "region"]) { const value = scope.query.get(key); if (value && !params.has(key)) params.set(key, value); }
  return `/dashboard/organization${path}${params.size ? `?${params}` : ""}`;
};

/** What each branch owes its suppliers, by the rule of the supplier page: goods received, less payments and returns. */
export async function owedToSuppliers(ids: string[]) {
  const rows = ids.length ? await prisma.$queryRaw<{ id: string; owed: number }[]>`
    WITH goods AS (
      SELECT p."supplierId", ROUND(SUM(i.received * i."unitPrice") * CASE WHEN SUM(i.quantity * i."unitPrice") > 0
        THEN (SUM(i.quantity * i."unitPrice") + p.tax + p.transport + p."otherCharges" - p.discount) / SUM(i.quantity * i."unitPrice") ELSE 1 END, 2) AS value
      FROM "PurchaseOrder" p JOIN "PurchaseOrderItem" i ON i."purchaseOrderId" = p.id WHERE p."restaurantId" = ANY(${ids}::text[]) GROUP BY p.id
    ), paid AS (SELECT "supplierId", SUM(amount) AS value FROM "SupplierPayment" WHERE "restaurantId" = ANY(${ids}::text[]) GROUP BY 1)
    SELECT "restaurantId" AS id, SUM(GREATEST(0, owed))::float8 AS owed FROM (
      SELECT s."restaurantId", s."openingBalance" + COALESCE((SELECT SUM(value) FROM goods g WHERE g."supplierId" = s.id), 0) - COALESCE((SELECT value FROM paid WHERE paid."supplierId" = s.id), 0) AS owed
      FROM "Supplier" s WHERE s."restaurantId" = ANY(${ids}::text[])) x GROUP BY 1` : [];
  return new Map(rows.map((r) => [r.id, roundMoney(r.owed)]));
}

export interface DishRow { id: string; name: string; branchId: string; quantity: number; revenue: number }

/** Portions sold per dish and branch. Copies of one master dish count as the same dish. */
export async function dishSales(organizationId: string, branches: OrgBranch[], asked: Asked, which: "current" | "previous" = "current"): Promise<DishRow[]> {
  const parts = await Promise.all(clocksOf(branches, asked).map(({ ids, window }) => {
    const { start, end } = which === "current" ? window : window.previous;
    return prisma.$queryRaw<DishRow[]>`
      SELECT COALESCE(s."sourceId", i."menuItemId", i."comboDealId", i."nameSnapshot") AS id, MAX(i."nameSnapshot") AS name, o."restaurantId" AS "branchId", SUM(i.quantity)::int AS quantity, SUM(i.quantity * i."unitPrice")::float8 AS revenue
      FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id LEFT JOIN "SharedRecord" s ON s.kind = 'DISH' AND s."targetId" = i."menuItemId" AND s."organizationId" = ${organizationId}
      WHERE o."restaurantId" = ANY(${ids}::text[]) AND ${IS_SOLD} AND ${SOLD_AT} >= ${start} AND ${SOLD_AT} < ${end} GROUP BY 1, 3`;
  }));
  return parts.flat();
}

export function dishTotals(rows: readonly DishRow[]) {
  return [...Map.groupBy(rows, (r) => r.id)].map(([id, own]) => {
    const best = own.reduce((a, b) => (b.quantity > a.quantity ? b : a));
    return { id, name: best.name, quantity: own.reduce((s, r) => s + r.quantity, 0), revenue: sumMoney(own.map((r) => roundMoney(r.revenue))), branches: own.length, bestBranch: best.branchId };
  }).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}

/** The same days one year earlier. A period still running is compared only up to the same day. */
export function yearBefore(window: Window, timezone: string, now: Date): Asked {
  const today = localDay(now, timezone);
  const back = (day: string) => { const [y, m, d] = day.split("-").map(Number); return m === 2 && d === 29 ? `${y - 1}-02-28` : `${y - 1}${day.slice(4)}`; };
  return { key: "custom", custom: { from: back(window.from), to: back(window.to > today ? today : window.to) } };
}

export const shareOf = (part: number, whole: number) => (part < 0 || whole <= 0 ? null : percent(part, whole));
