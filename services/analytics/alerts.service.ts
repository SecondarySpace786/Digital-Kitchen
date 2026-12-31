import "server-only";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { ALERT_STATES, needsNote, nextStates, RULE_KEYS, RULES, type AlertState, type Evidence, type RuleKey } from "@/lib/analytics/alerts";
import { detect, expenseRanges, type AlertFacts, type DayFacts } from "@/lib/analytics/detect";
import { ConflictError, NotFoundError, AppError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { deliveryReady } from "@/services/delivery/ready";
import { loyaltyReady } from "@/services/loyalty/ready";
import { daysBetween } from "@/lib/analytics/buckets";
import { act, id, profileOf, READERS, text, type Actor, type Resource } from "./context";
import { salesRows, zoned } from "./facts.service";
import { readSettings } from "./settings.service";
import { analyticsReady, requireAnalytics } from "./ready";

const CHECK = 7;
const LOOK_BACK = CHECK + 56;

export async function alertFacts(restaurantId: string, now = new Date()): Promise<AlertFacts> {
  const { timezone, createdAt } = await profileOf(restaurantId);
  const today = localDay(now, timezone);
  const from = addDays(today, -LOOK_BACK);
  const [start, recent] = [startOfDay(from, timezone), startOfDay(addDays(today, 1 - CHECK), timezone)];
  const day = (column: string) => Prisma.sql`to_char(${zoned(Prisma.raw(column), timezone)}, 'YYYY-MM-DD')`;
  const ranges = expenseRanges(today);
  const spent = async (r: { from: string; to: string }) => Number((await prisma.expense.aggregate({ where: { restaurantId, status: "APPROVED", date: { gte: startOfDay(r.from, timezone), lt: startOfDay(addDays(r.to, 1), timezone) } }, _sum: { amount: true } }))._sum.amount ?? 0);
  const [sales, placed, stock, points, drawers, expenses, payments, riders, spentNow, spentBefore] = await Promise.all([
    salesRows(restaurantId, { start, end: now }, timezone),
    prisma.$queryRaw<{ day: string; placed: number; cancelled: number; free: number }[]>`
      SELECT ${day('o."createdAt"')} AS day, COUNT(*) FILTER (WHERE o."orderNumber" NOT LIKE 'FREE-%')::int AS placed, COUNT(*) FILTER (WHERE o."orderNumber" NOT LIKE 'FREE-%' AND o.status = 'CANCELLED')::int AS cancelled,
        COALESCE(SUM((SELECT SUM(i.quantity) FROM "OrderItem" i WHERE i."orderId" = o.id AND (i."unitPrice" = 0 OR o."orderNumber" LIKE 'FREE-%'))) FILTER (WHERE o.status <> 'CANCELLED'), 0)::int AS free
      FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o."createdAt" >= ${start} AND o."createdAt" <= ${now} GROUP BY 1`,
    prisma.$queryRaw<{ day: string; waste: number; counted: number }[]>`
      SELECT ${day('s."createdAt"')} AS day, COALESCE(SUM(s.cost) FILTER (WHERE s.type = 'WASTAGE'), 0)::float8 AS waste, COALESCE(SUM(s.cost) FILTER (WHERE s.type = 'CORRECTION'), 0)::float8 AS counted
      FROM "StockMovement" s WHERE s."restaurantId" = ${restaurantId} AND s.type IN ('WASTAGE', 'CORRECTION') AND s."createdAt" >= ${start} AND s."createdAt" <= ${now} GROUP BY 1`,
    (await loyaltyReady()) ? prisma.$queryRaw<{ day: string; points: number }[]>`
      SELECT ${day('e."createdAt"')} AS day, SUM(t."pointsDelta")::int AS points FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId"
      WHERE e."restaurantId" = ${restaurantId} AND e.type = 'ADJUSTMENT' AND t."pointsDelta" > 0 AND e."createdAt" >= ${start} AND e."createdAt" <= ${now} GROUP BY 1` : [],
    prisma.cashSession.findMany({ where: { restaurantId, closedAt: { gte: recent, lte: now }, counted: { not: null } } }),
    prisma.expense.findMany({ where: { restaurantId, status: { not: "REJECTED" }, recurringId: null, date: { gte: addDate(recent, -3), lte: now } }, orderBy: { createdAt: "asc" } }),
    // Two equal payments are suspicious only when together they are more than the bill.
    prisma.$queryRaw<{ a: string; b: string; at: Date; amount: number; number: string }[]>`
      SELECT p.id AS a, q.id AS b, q."createdAt" AS at, q.amount::float8 AS amount, o."orderNumber" AS number FROM "Payment" p JOIN "Payment" q ON q."orderId" = p."orderId" AND q.amount = p.amount AND q.method = p.method AND (q."createdAt", q.id) > (p."createdAt", p.id) AND q."createdAt" < p."createdAt" + interval '10 minutes'
      JOIN "Order" o ON o.id = p."orderId" WHERE p."restaurantId" = ${restaurantId} AND p.status = 'SUCCEEDED' AND q.status = 'SUCCEEDED' AND q."createdAt" >= ${recent} AND q."createdAt" <= ${now}
        AND (SELECT SUM(x.amount) FROM "Payment" x WHERE x."orderId" = o.id AND x.status = 'SUCCEEDED') > o."totalAmount" + 0.01`,
    (await deliveryReady()) ? prisma.deliveryRider.findMany({ where: { restaurantId, cash: { some: {} } }, select: { id: true, name: true, cash: { select: { amount: true, createdAt: true }, orderBy: { createdAt: "asc" } } } }) : [],
    spent(ranges.now), spent(ranges.before),
  ]);
  const byDay = <T extends { day: string }>(rows: T[]) => Map.groupBy(rows, (r) => r.day);
  const [s, p, m, l] = [byDay(sales), byDay(placed), byDay(stock), byDay(points)];
  const sum = (rows: (typeof sales) | undefined, key: "net" | "gross" | "discount" | "refund" | "orders") => sumMoney((rows ?? []).map((r) => r[key]));
  const opened = [...s.keys(), ...p.keys()].sort()[0] ?? localDay(createdAt, timezone);
  const days = daysBetween(opened > from ? opened : from, today).map((d): DayFacts => ({
    day: d, orders: sum(s.get(d), "orders"), net: sum(s.get(d), "net"), gross: sum(s.get(d), "gross"), discount: sum(s.get(d), "discount"), refund: sum(s.get(d), "refund"),
    placed: p.get(d)?.[0].placed ?? 0, cancelled: p.get(d)?.[0].cancelled ?? 0, free: p.get(d)?.[0].free ?? 0, waste: m.get(d)?.[0].waste ?? 0, counted: m.get(d)?.[0].counted ?? 0, points: l.get(d)?.[0].points ?? 0,
  }));
  const pairs = expenses.flatMap((b, i) => {
    const a = expenses.slice(0, i).find((x) => Number(x.amount) === Number(b.amount) && x.categoryCode === b.categoryCode && (x.payee ?? x.title).trim().toLowerCase() === (b.payee ?? b.title).trim().toLowerCase() && Math.abs(x.date.getTime() - b.date.getTime()) <= 3 * 86_400_000);
    return a && b.createdAt >= recent ? [{ key: `${a.id}:${b.id}`, day: localDay(b.createdAt, timezone), kind: "Expense" as const, label: `${a.title} on ${localDay(a.date, timezone)}`, other: `${b.title} on ${localDay(b.date, timezone)}`, amount: Number(b.amount) }] : [];
  });
  return {
    today, days, check: CHECK, expenses: { now: spentNow, before: spentBefore, ...ranges.now },
    drawers: drawers.map((d) => ({ id: d.id, day: localDay(d.closedAt!, timezone), cashier: d.cashierName, expected: Number(d.expected ?? 0), counted: Number(d.counted), reason: d.reason })),
    duplicates: [...pairs, ...payments.map((x) => ({ key: `${x.a}:${x.b}`, day: localDay(x.at, timezone), kind: "Payment" as const, label: `First payment of order ${x.number}`, other: `Second payment of order ${x.number}`, amount: x.amount }))],
    riders: riders.flatMap((r) => {
      let paid = -sumMoney(r.cash.filter((c) => Number(c.amount) < 0).map((c) => c.amount));
      const open = r.cash.filter((c) => Number(c.amount) > 0).find((c) => { paid -= Number(c.amount); return paid < -0.005; });
      return open ? [{ id: r.id, name: r.name, held: sumMoney(r.cash.map((c) => c.amount)), since: localDay(open.createdAt, timezone) }] : [];
    }),
  };
}
const addDate = (at: Date, days: number) => new Date(at.getTime() + days * 86_400_000);

/** Finds unusual days and stores each one once. A stored alert keeps its review; only a new one still follows the figures. */
export async function scanAlerts(restaurantId: string, now = new Date()) {
  if (!(await analyticsReady())) return 0;
  const [facts, settings] = await Promise.all([alertFacts(restaurantId, now), readSettings(restaurantId)]);
  const found = detect(facts, settings.alerts);
  if (!found.length) return 0;
  const known = await prisma.businessAlert.findMany({ where: { restaurantId, dedupeKey: { in: found.map((f) => f.key) } }, select: { id: true, dedupeKey: true, status: true, current: true } });
  const data = (f: (typeof found)[number]) => ({ severity: f.severity, title: RULES[f.rule].label, explanation: f.explanation, advice: RULES[f.rule].advice, unit: RULES[f.rule].unit, current: f.current, comparison: f.comparison, day: f.day, evidence: f.evidence as unknown as Prisma.InputJsonValue });
  const { count } = await prisma.businessAlert.createMany({ data: found.filter((f) => !known.some((k) => k.dedupeKey === f.key)).map((f) => ({ restaurantId, rule: f.rule, dedupeKey: f.key, history: [], ...data(f) })), skipDuplicates: true });
  await Promise.all(found.flatMap((f) => {
    const k = known.find((x) => x.dedupeKey === f.key);
    return k?.status === "OPEN" && Number(k.current) !== f.current ? [prisma.businessAlert.updateMany({ where: { id: k.id, status: "OPEN" }, data: data(f) })] : [];
  }));
  return count;
}

const scanned = new Map<string, number>();
/** Screens refresh often; the records are searched at most once a minute per server. */
export async function scanSoon(restaurantId: string) {
  if ((scanned.get(restaurantId) ?? 0) > Date.now() - 60_000) return;
  scanned.set(restaurantId, Date.now());
  if (scanned.size > 5000) scanned.clear();
  await scanAlerts(restaurantId);
}

interface Step { at: string; by: string; from: string; to: string; note: string | null }
export const rulesFor = (actor: Actor) => RULE_KEYS.filter((k) => can(actor, RULES[k].permission));

export async function listAlerts(actor: Actor, state?: string) {
  if (!(await analyticsReady())) return { ready: false, alerts: [], counts: {} as Record<string, number>, rules: rulesFor(actor) };
  await scanSoon(actor.restaurantId);
  const where = { restaurantId: actor.restaurantId, rule: { in: rulesFor(actor) } };
  const [rows, counts] = await Promise.all([
    prisma.businessAlert.findMany({ where: { ...where, ...(state === "all" ? {} : state && state in ALERT_STATES ? { status: state } : { status: { in: ["OPEN", "ACKNOWLEDGED", "INVESTIGATING"] } }) }, orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: 100 }),
    prisma.businessAlert.groupBy({ by: ["status"], where, _count: true }),
  ]);
  return {
    ready: true, rules: rulesFor(actor), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Record<string, number>,
    alerts: rows.map((r) => ({
      id: r.id, rule: r.rule as RuleKey, severity: r.severity, title: r.title, explanation: r.explanation, advice: r.advice, unit: r.unit, day: r.day, current: Number(r.current), comparison: r.comparison === null ? null : Number(r.comparison), status: r.status as AlertState, note: r.note,
      evidence: r.evidence as unknown as Evidence[], history: r.history as unknown as Step[], next: nextStates(r.status), createdAt: r.createdAt,
    })),
  };
}
export type AlertList = Awaited<ReturnType<typeof listAlerts>>;

export const alertsResource: Resource = {
  any: [...new Set([...READERS, ...RULE_KEYS.map((k) => RULES[k].permission)])],
  read: (actor, query) => listAlerts(actor, query.get("state") ?? undefined),
  actions: {
    review: act(null, z.object({ id, to: z.enum(["ACKNOWLEDGED", "INVESTIGATING", "RESOLVED", "DISMISSED"]), note: text.optional() }), async (actor, input) => {
      await requireAnalytics();
      const row = await prisma.businessAlert.findFirst({ where: { id: input.id, restaurantId: actor.restaurantId, rule: { in: rulesFor(actor) } } });
      if (!row) throw new NotFoundError("This alert no longer exists.");
      if (!nextStates(row.status).includes(input.to)) throw new ConflictError(`This alert is already ${ALERT_STATES[row.status as AlertState]?.toLowerCase() ?? row.status}. Refresh to see the latest state.`);
      if (needsNote(input.to) && !input.note) throw new AppError("Write a short note about what you found.", 422, "NOTE_NEEDED");
      const step: Step = { at: new Date().toISOString(), by: actor.name ?? "Staff", from: row.status, to: input.to, note: input.note || null };
      const { count } = await prisma.businessAlert.updateMany({ where: { id: row.id, status: row.status }, data: { status: input.to, note: input.note || row.note, history: [...(row.history as unknown as Step[]), step] as unknown as Prisma.InputJsonValue } });
      if (!count) throw new ConflictError("Someone else has just changed this alert. Refresh to see the latest state.");
      await recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: `Alert "${row.title}" of ${row.day}: ${ALERT_STATES[input.to]}`, entityType: "BusinessAlert", entityId: row.id });
    }),
  },
};
