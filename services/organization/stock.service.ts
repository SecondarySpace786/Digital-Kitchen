import "server-only";
import { formatQuantity, round } from "@/lib/inventory/units";
import { groupStock, isDead, stockState, suggestTransfers, type StockLine } from "@/lib/organization/stock";
import { FINISHED, onTheWay } from "@/lib/organization/transfers";
import { prisma } from "@/lib/prisma";
import type { OrgActor, OrgResource } from "./context";

const USAGE_DAYS = 14;
const NEAR_DAYS = 7;

/** One line per active ingredient of the given branches. */
export async function stockLines(ids: string[], now = new Date()): Promise<StockLine[]> {
  if (!ids.length) return [];
  return prisma.$queryRaw<StockLine[]>`
    SELECT i.id, i."restaurantId" AS "branchId", i.name, i.sku, i."baseUnit" AS unit, i.reserved::float8 AS reserved, i."averageCost"::float8 AS "unitCost",
      i."minimumStock"::float8 AS minimum, i."reorderLevel"::float8 AS reorder, i."maximumStock"::float8 AS maximum,
      COALESCE(b."onHand", 0)::float8 AS "onHand", COALESCE(b.expired, 0)::float8 AS expired, COALESCE(b."nearExpiry", 0)::float8 AS "nearExpiry", COALESCE(b.value, 0)::float8 AS value,
      COALESCE(-m.used / ${USAGE_DAYS}, 0)::float8 AS "dailyUsage", l.at AS "lastUsed"
    FROM "Ingredient" i
    LEFT JOIN (
      SELECT "ingredientId", SUM(remaining) AS "onHand", SUM(remaining) FILTER (WHERE "expiresAt" < ${now}) AS expired,
        SUM(remaining) FILTER (WHERE "expiresAt" >= ${now} AND "expiresAt" < ${new Date(now.getTime() + NEAR_DAYS * 86_400_000)}) AS "nearExpiry", SUM(remaining * "unitCost") AS value
      FROM "IngredientBatch" WHERE "restaurantId" = ANY(${ids}::text[]) AND remaining <> 0 GROUP BY 1
    ) b ON b."ingredientId" = i.id
    LEFT JOIN (
      SELECT "ingredientId", SUM(quantity) AS used FROM "StockMovement"
      WHERE "restaurantId" = ANY(${ids}::text[]) AND type IN ('CONSUMPTION', 'PREPARATION') AND quantity < 0 AND "createdAt" >= ${new Date(now.getTime() - USAGE_DAYS * 86_400_000)} GROUP BY 1
    ) m ON m."ingredientId" = i.id
    LEFT JOIN LATERAL (
      SELECT s."createdAt" AS at FROM "StockMovement" s WHERE s."ingredientId" = i.id AND s.quantity < 0 ORDER BY s."createdAt" DESC LIMIT 1
    ) l ON true
    WHERE i."restaurantId" = ANY(${ids}::text[]) AND i."isActive" ORDER BY i.name`;
}

export const ingredientLinks = (organizationId: string) =>
  prisma.sharedRecord.findMany({ where: { organizationId, kind: "INGREDIENT" }, select: { sourceId: true, targetId: true } });

/** What left one branch and has not been received, returned or settled. Each transfer is counted once, however many branches are shown. */
export async function inTransit(organizationId: string, ids: string[]) {
  const transfers = await prisma.stockTransfer.findMany({
    where: { organizationId, dispatchedAt: { not: null }, status: { notIn: FINISHED }, OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] },
    include: { items: true },
  });
  return transfers.flatMap((t) => t.items.flatMap((item) => {
    const line = { dispatched: Number(item.dispatched), received: Number(item.received), damaged: Number(item.damaged), missing: Number(item.missing), returned: Number(item.returned), unitCost: Number(item.unitCost) };
    const open = round(onTheWay(line) + (t.status === "DISPUTED" ? line.damaged + line.missing : 0));
    return open > 0 ? [{ transferId: t.id, number: t.number, status: t.status, fromId: t.fromId, toId: t.toId, ingredientId: item.fromIngredientId, name: item.name, unit: item.unit, quantity: open, value: round(open * line.unitCost, 2), since: t.dispatchedAt! }] : [];
  }));
}

export async function readStock(actor: OrgActor) {
  const branches = actor.where("org.stock");
  const ids = branches.map((b) => b.id);
  const [lines, links, moving] = await Promise.all([stockLines(ids), ingredientLinks(actor.organization.id), inTransit(actor.organization.id, ids)]);
  const groups = groupStock(lines, links);
  const nameOf = new Map(actor.branches.map((b) => [b.id, b.name]));
  const kindOf = new Map(branches.map((b) => [b.id, b.kind]));
  const sum = (list: readonly StockLine[], key: "onHand" | "reserved" | "value" | "nearExpiry") => round(list.reduce((s, l) => s + l[key], 0), key === "value" ? 2 : 3);
  const now = new Date();
  return {
    branches: branches.map((b) => ({ id: b.id, name: b.name, code: b.code, kind: b.kind, value: sum(lines.filter((l) => l.branchId === b.id), "value"), items: lines.filter((l) => l.branchId === b.id && l.onHand > 0).length })),
    totals: { value: sum(lines, "value"), moving: round(moving.reduce((s, m) => s + m.value, 0), 2), low: lines.filter((l) => stockState(l) === "LOW").length, out: lines.filter((l) => stockState(l) === "OUT").length, near: lines.filter((l) => l.nearExpiry > 0).length, dead: lines.filter((l) => isDead(l, now)).length },
    rows: groups.map((group) => {
      const transit = moving.filter((m) => group.some((l) => l.id === m.ingredientId));
      return {
        id: group[0].id, name: group[0].name, sku: group.find((l) => l.sku)?.sku ?? null, unit: group[0].unit,
        warehouse: sum(group.filter((l) => kindOf.get(l.branchId) === "WAREHOUSE"), "onHand"), branchStock: sum(group.filter((l) => kindOf.get(l.branchId) !== "WAREHOUSE"), "onHand"),
        onHand: sum(group, "onHand"), reserved: sum(group, "reserved"), transit: round(transit.reduce((s, m) => s + m.quantity, 0)), nearExpiry: sum(group, "nearExpiry"), value: sum(group, "value"),
        places: group.map((l) => ({ branchId: l.branchId, branch: nameOf.get(l.branchId), onHand: l.onHand, reserved: l.reserved, expired: l.expired, nearExpiry: l.nearExpiry, value: round(l.value, 2), unitCost: l.unitCost, state: stockState(l), dead: isDead(l, now), lastUsed: l.lastUsed })),
      };
    }),
    moving: moving.map((m) => ({ ...m, from: nameOf.get(m.fromId), to: nameOf.get(m.toId) })),
    suggestions: suggestTransfers(groups, (id) => kindOf.get(id) === "WAREHOUSE").map((s) => ({ ...s, from: nameOf.get(s.fromId), to: nameOf.get(s.toId), text: `${formatQuantity(s.quantity, s.unit)} ${s.name}` })),
  };
}

export const stockResource = { any: ["org.stock"], read: readStock } satisfies OrgResource;
