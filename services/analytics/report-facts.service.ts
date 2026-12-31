import "server-only";
import { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import type { DataSetKey, FactRow } from "@/lib/analytics/builder";
import { CHANNELS, SOURCES, type Channel, type Source } from "@/lib/analytics/channels";
import { mergeShifts } from "@/lib/analytics/shifts";
import { ACCOUNT } from "@/lib/finance/accounts";
import { localDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS } from "@/lib/rbac";
import { getZonedParts } from "@/lib/timezone";
import { cxReady } from "@/services/cx/ready";
import { deliveryFacts } from "@/services/delivery/analytics.service";
import { deliveryReady } from "@/services/delivery/ready";
import { loyaltyReady } from "@/services/loyalty/ready";
import { CLOSED_COMPLAINTS } from "@/lib/cx/complaints";
import { accountsOf, bookRows, dailyProfit } from "./books.service";
import type { Scope } from "./context";
import { IS_ORDER, IS_SOLD, salesRows, SOLD_AT, zoned } from "./facts.service";

type Loader = (scope: Scope) => Promise<FactRow[]>;
type Raw = Record<string, string | number | null> & { day: string };

const METHOD: Record<string, string> = { CASH: "Cash", BANK_TRANSFER: "Bank transfer", CARD: "Card", APPLE_PAY: "Apple Pay", GOOGLE_PAY: "Google Pay", EASYPAISA: "Easypaisa", JAZZCASH: "JazzCash" };
const MOVEMENT: Record<string, string> = { CONSUMPTION: "Used in orders", WASTAGE: "Wastage", PURCHASE: "Purchase", PURCHASE_RETURN: "Return to supplier", CORRECTION: "Count correction", STOCK_IN: "Added by hand", STOCK_OUT: "Taken out by hand", OPENING: "Opening stock", TRANSFER: "Transfer" };
const words = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());

const day = (at: Prisma.Sql, zone: string) => Prisma.sql`to_char(${zoned(at, zone)}, 'YYYY-MM-DD')`;
const hour = (at: Prisma.Sql, zone: string) => Prisma.sql`EXTRACT(HOUR FROM ${zoned(at, zone)})::int`;
const sold = ({ window }: Scope) => Prisma.sql`${IS_SOLD} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end}`;
const within = (column: Prisma.Sql, { window }: Scope) => Prisma.sql`${column} >= ${window.start} AND ${column} < ${window.end}`;

/** Splits a database row into dimensions, numbers and people by the names given. */
const rowsOf = (rows: Raw[], is: string[], n: string[], who: string[] = []): FactRow[] => rows.map((r) => ({
  day: r.day, hour: typeof r.hour === "number" ? r.hour : undefined, is: Object.fromEntries(is.map((k) => [k, String(r[k] ?? "")])), n: Object.fromEntries(n.map((k) => [k, Number(r[k] ?? 0)])), who: Object.fromEntries(who.flatMap((k) => (r[k] ? [[k, String(r[k])]] : []))),
}));

const LOADERS: Record<DataSetKey, Loader> = {
  sales: async ({ restaurantId, window, profile }) => (await salesRows(restaurantId, window, profile.timezone)).map((r) => ({ day: r.day, hour: r.hour, is: { channel: CHANNELS[r.channel], source: SOURCES[r.source] }, n: { net: r.net, gross: r.gross, discount: r.discount, refund: r.refund, orders: r.orders, tax: r.tax, service: r.service, delivery: r.delivery } })),

  orders: async (scope) => {
    const zone = scope.profile.timezone, at = Prisma.sql`o."createdAt"`;
    const rows = await prisma.$queryRaw<Raw[]>`
      SELECT ${day(at, zone)} AS day, ${hour(at, zone)} AS hour, o."orderType"::text AS channel, CASE WHEN o."orderNumber" LIKE 'POS-%' THEN 'POS' WHEN o."orderType" = 'DELIVERY' THEN 'DELIVERY' WHEN o."guestKey" IS NOT NULL THEN 'QR' ELSE 'STAFF' END AS source, t.zone AS area,
        COUNT(*)::int AS placed, COUNT(*) FILTER (WHERE ${IS_SOLD})::int AS completed, COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled, COALESCE(SUM((SELECT SUM(i.quantity) FROM "OrderItem" i WHERE i."orderId" = o.id)), 0)::int AS items
      FROM "Order" o LEFT JOIN "Table" t ON t.id = o."tableId" WHERE o."restaurantId" = ${scope.restaurantId} AND ${IS_ORDER} AND ${within(at, scope)} GROUP BY 1, 2, 3, 4, 5`;
    return rowsOf(rows, ["channel", "source", "area"], ["placed", "completed", "cancelled", "items"]).map((r) => ({ ...r, is: { channel: CHANNELS[r.is.channel as Channel], source: SOURCES[r.is.source as Source], area: r.is.area || "No table" } }));
  },

  payments: async (scope) => {
    const zone = scope.profile.timezone, at = Prisma.sql`p."createdAt"`;
    const rows = await prisma.$queryRaw<Raw[]>`
      SELECT ${day(at, zone)} AS day, ${hour(at, zone)} AS hour, p.method::text AS method, SUM(p.amount)::float8 AS taken, SUM(p."tipAmount")::float8 AS tips, COUNT(*)::int AS payments
      FROM "Payment" p WHERE p."restaurantId" = ${scope.restaurantId} AND p.status IN ('SUCCEEDED', 'REFUNDED') AND ${within(at, scope)} GROUP BY 1, 2, 3`;
    return rowsOf(rows, ["method"], ["taken", "tips", "payments"]).map((r) => ({ ...r, is: { method: METHOD[r.is.method] ?? r.is.method } }));
  },

  finance: async ({ restaurantId, window, profile, actor }) => {
    const [{ rows }, accounts] = await Promise.all([bookRows(restaurantId, window, profile.timezone), accountsOf(restaurantId)]);
    const salaries = can(actor, "finance.reports");
    const hidden = (code: string) => !salaries && (code === ACCOUNT.salaries || code === ACCOUNT.bonuses);
    return [...dailyProfit(rows, accounts)].flatMap(([d, p]): FactRow[] => [
      { day: d, is: { account: "Sales" }, n: { net: p.netSales, gross: p.netSales, operating: p.netSales } },
      ...p.costRows.map((r) => ({ day: d, is: { account: r.name }, n: { cogs: r.amount, gross: -r.amount, operating: -r.amount } })),
      ...p.expenseRows.map((r) => ({ day: d, is: { account: hidden(r.code) ? "Other running costs" : r.name }, n: { expenses: r.amount, operating: -r.amount } })),
    ]);
  },

  inventory: async (scope) => {
    const at = Prisma.sql`s."createdAt"`;
    const rows = await prisma.$queryRaw<Raw[]>`
      SELECT ${day(at, scope.profile.timezone)} AS day, i.name AS ingredient, s.type::text AS movement, -SUM(SIGN(s.quantity) * s.cost)::float8 AS out, COUNT(*)::int AS movements
      FROM "StockMovement" s JOIN "Ingredient" i ON i.id = s."ingredientId" WHERE s."restaurantId" = ${scope.restaurantId} AND s.type NOT IN ('RESERVATION', 'RELEASE') AND ${within(at, scope)} GROUP BY 1, 2, 3`;
    return rows.map((r) => {
      const out = Number(r.out), type = String(r.movement);
      return { day: r.day, is: { ingredient: String(r.ingredient), movement: MOVEMENT[type] ?? words(type) }, n: { movements: Number(r.movements), used: type === "CONSUMPTION" ? out : 0, waste: type === "WASTAGE" ? out : 0, bought: type.startsWith("PURCHASE") ? -out : 0, counted: type === "CORRECTION" ? out : 0 } };
    });
  },

  customers: async (scope) => {
    const zone = scope.profile.timezone;
    const rows = await prisma.$queryRaw<Raw[]>`
      SELECT day, channel, customer, orders, spend, CASE WHEN first >= day THEN 'New' ELSE 'Returning' END AS guest FROM (
        SELECT ${day(SOLD_AT, zone)} AS day, o."orderType"::text AS channel, o."customerId" AS customer, COUNT(*)::int AS orders, SUM(o."totalAmount" - o."taxAmount")::float8 AS spend,
          (SELECT to_char(MIN(${zoned(Prisma.sql`COALESCE(p."servedAt", p."completedAt", p."updatedAt")`, zone)}), 'YYYY-MM-DD') FROM "Order" p WHERE p."customerId" = o."customerId" AND p.status IN ('SERVED', 'COMPLETED') AND p."orderNumber" NOT LIKE 'FREE-%') AS first
        FROM "Order" o WHERE o."restaurantId" = ${scope.restaurantId} AND o."customerId" IS NOT NULL AND ${IS_ORDER} AND ${sold(scope)} GROUP BY 1, 2, 3
      ) x`;
    return rowsOf(rows, ["channel", "guest"], ["orders", "spend"], ["customer"]).map((r) => ({ ...r, is: { ...r.is, channel: CHANNELS[r.is.channel as Channel] } }));
  },

  workforce: async ({ restaurantId, window, profile, now }) => {
    const [users, shifts] = await Promise.all([
      prisma.user.findMany({ where: { restaurantId }, select: { id: true, name: true, role: true, customRole: { select: { name: true } } } }),
      prisma.staffShift.findMany({ where: { restaurantId, clockInAt: { gte: window.start, lt: window.end } }, select: { userId: true, clockInAt: true, clockOutAt: true } }),
    ]);
    return users.flatMap((u): FactRow[] => {
      const own = mergeShifts(shifts.filter((s) => s.userId === u.id).map((s) => ({ from: s.clockInAt.getTime(), to: Math.min((s.clockOutAt ?? now).getTime(), s.clockInAt.getTime() + 16 * 3_600_000) })));
      return [...Map.groupBy(own, (s) => localDay(new Date(s.from), profile.timezone))].map(([d, list]) => {
        const hours = list.reduce((s, x) => s + (x.to - x.from) / 3_600_000, 0);
        return { day: d, is: { staff: u.name, role: u.customRole?.name ?? ROLE_LABELS[u.role] ?? u.role }, n: { hours, shifts: list.length, overtime: Math.max(0, hours - 8) }, who: { person: u.id } };
      });
    });
  },

  kitchen: async (scope) => {
    const zone = scope.profile.timezone;
    const time = Prisma.sql`EXTRACT(EPOCH FROM i."readyAt" - i."startedAt") / 60`;
    return rowsOf(await prisma.$queryRaw<Raw[]>`
      SELECT ${day(SOLD_AT, zone)} AS day, ${hour(SOLD_AT, zone)} AS hour, COALESCE(k.name, 'No station') AS station, i."nameSnapshot" AS dish, SUM(i.quantity)::int AS portions,
        COALESCE(SUM(${time}) FILTER (WHERE i."readyAt" > i."startedAt"), 0)::float8 AS minutes, COUNT(*) FILTER (WHERE i."readyAt" > i."startedAt")::int AS timed, COUNT(*) FILTER (WHERE i."readyAt" > i."startedAt" AND ${time} > m."prepTimeMinutes")::int AS slow
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" LEFT JOIN "KitchenStation" k ON k.id = i."kitchenStationId" LEFT JOIN "MenuItem" m ON m.id = i."menuItemId" WHERE o."restaurantId" = ${scope.restaurantId} AND ${sold(scope)} GROUP BY 1, 2, 3, 4`, ["station", "dish"], ["portions", "minutes", "timed", "slow"]);
  },

  delivery: async ({ restaurantId, window, profile }) => {
    if (!(await deliveryReady())) return [];
    return (await deliveryFacts(restaurantId, window)).map((f): FactRow => {
      const delivered = f.leg === "DELIVERED", promised = delivered && !!f.promisedTo && !!f.deliveredAt, minutes = f.deliveredAt ? (f.deliveredAt.getTime() - f.startAt.getTime()) / 60_000 : -1;
      return {
        day: localDay(f.createdAt, profile.timezone), hour: Number(getZonedParts(f.createdAt, profile.timezone).hour), is: { zone: f.zone ?? "No zone", rider: f.rider ?? "No rider" },
        n: { total: 1, delivered: Number(delivered), failed: Number(["FAILED", "RETURNING", "RETURNED"].includes(f.leg)), promised: Number(promised), onTime: Number(promised && f.deliveredAt! <= f.promisedTo!), timed: Number(delivered && minutes >= 0), minutes: delivered && minutes >= 0 ? minutes : 0, fees: delivered && !f.orderCancelled ? f.fee : 0, pay: f.riderPay },
      };
    });
  },

  marketing: async (scope) => {
    if (!(await loyaltyReady())) return [];
    const at = Prisma.sql`m."createdAt"`;
    return rowsOf(await prisma.$queryRaw<Raw[]>`
      SELECT ${day(at, scope.profile.timezone)} AS day, COALESCE(c.name, 'Automatic messages') AS campaign, m.channel AS medium, m.purpose, m."customerId" AS customer, COUNT(*)::int AS messages, COUNT(*) FILTER (WHERE m.status = 'SENT')::int AS sent, COUNT(*) FILTER (WHERE m.status = 'FAILED')::int AS failed, COUNT(m."readAt")::int AS read
      FROM "MarketingMessage" m LEFT JOIN "Campaign" c ON c.id = m."campaignId" WHERE m."restaurantId" = ${scope.restaurantId} AND ${within(at, scope)} GROUP BY 1, 2, 3, 4, 5`, ["campaign", "medium", "purpose"], ["messages", "sent", "failed", "read"], ["customer"]).map((r) => ({ ...r, is: { campaign: r.is.campaign, medium: words(r.is.medium), purpose: words(r.is.purpose) } }));
  },

  loyalty: async (scope) => {
    if (!(await loyaltyReady())) return [];
    const at = Prisma.sql`e."createdAt"`;
    return rowsOf(await prisma.$queryRaw<Raw[]>`
      SELECT ${day(at, scope.profile.timezone)} AS day, e.type AS kind, e."customerId" AS customer, COUNT(*)::int AS entries, SUM(GREATEST(t."pointsDelta", 0))::int AS issued, SUM(GREATEST(-t."pointsDelta", 0))::int AS used
      FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId" WHERE e."restaurantId" = ${scope.restaurantId} AND ${within(at, scope)} GROUP BY 1, 2, 3`, ["kind"], ["entries", "issued", "used"], ["customer"]).map((r) => ({ ...r, is: { kind: words(r.is.kind) } }));
  },

  complaints: async ({ restaurantId, window, profile }) => {
    if (!(await cxReady())) return [];
    const rows = await prisma.complaint.findMany({ where: { restaurantId, onHold: false, createdAt: { gte: window.start, lt: window.end } }, select: { createdAt: true, category: true, categoryGroup: true, dishName: true, priority: true, zone: true, status: true, firstResponseAt: true } });
    return rows.map((r) => ({
      day: localDay(r.createdAt, profile.timezone), is: { problem: r.category, group: r.categoryGroup, dish: r.dishName ?? "", priority: words(r.priority), area: r.zone ?? "" },
      n: { complaints: 1, resolved: Number(CLOSED_COMPLAINTS.includes(r.status as never)), critical: Number(r.priority === "CRITICAL"), answered: Number(!!r.firstResponseAt), minutes: r.firstResponseAt ? (r.firstResponseAt.getTime() - r.createdAt.getTime()) / 60_000 : 0 },
    }));
  },
};

export const loadFacts = (dataset: DataSetKey, scope: Scope) => LOADERS[dataset](scope);
