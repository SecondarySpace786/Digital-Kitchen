import "server-only";
import { ACCOUNT, CHART_OF_ACCOUNTS } from "@/lib/finance/accounts";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { localDay } from "@/lib/finance/period";
import { profitAndLoss, type Balance } from "@/lib/finance/statements";
import { prisma } from "@/lib/prisma";
import { balances, dailyTotals, settingsOf, syncLedger } from "@/services/finance/ledger.service";
import { organizationReady } from "@/services/organization/ready";
import { IS_SOLD, salesRows, SOLD_AT, unbookedRows, type BookRow, type Range } from "./facts.service";

export type Pnl = ReturnType<typeof profitAndLoss>;

/** Account totals per day: from the books where they are open, and by the same rules from the records before that. */
export async function bookRows(restaurantId: string, range: Range, timeZone: string): Promise<{ rows: BookRow[]; booksFrom: Date | null; opened: boolean }> {
  const settings = await settingsOf(restaurantId);
  const opened = !!settings?.activatedAt;
  const since = opened ? settings.startDate ?? new Date(0) : null;
  const before = { start: range.start, end: since && since < range.end ? since : range.end };
  const booked = since && since < range.end ? { start: since > range.start ? since : range.start, end: range.end } : null;
  const [early, late] = await Promise.all([
    before.start < before.end ? unbookedRows(restaurantId, before, timeZone) : [],
    booked ? dailyTotals(restaurantId, booked.start, booked.end, timeZone) : [],
  ]);
  return { rows: [...early, ...late], booksFrom: since, opened };
}

const CHART = new Map(CHART_OF_ACCOUNTS.map((a) => [a.code, a]));

export async function accountsOf(restaurantId: string) {
  const own = await prisma.financeAccount.findMany({ where: { restaurantId }, select: { code: true, name: true, type: true, isCash: true } });
  return new Map([...CHART].map(([code, a]) => [code, { code, name: a.name, type: a.type, isCash: !!a.isCash }] as const).concat(own.map((a) => [a.code, a] as const)));
}
export type Accounts = Awaited<ReturnType<typeof accountsOf>>;

export function pnlOf(rows: readonly BookRow[], accounts: Accounts): Pnl {
  const list: Balance[] = [...Map.groupBy(rows, (r) => r.code)].map(([code, own]) => ({
    ...(accounts.get(code) ?? { code, name: code, type: "EXPENSE" as const, isCash: false }),
    debit: sumMoney(own.map((r) => r.debit)), credit: sumMoney(own.map((r) => r.credit)),
  }));
  return profitAndLoss(list.sort((a, b) => a.code.localeCompare(b.code)));
}

export interface Gap { key: "NO_STOCK" | "MISSING_COST" | "NO_EXPENSES" | "NO_WAGES" | "PENDING"; text: string }

/** What is still missing before the profit can be called final. */
export async function profitGaps(restaurantId: string, range: Range, pnl: Pnl): Promise<Gap[]> {
  const [[cover], pending, stock] = await Promise.all([
    prisma.$queryRaw<{ sold: number; covered: number }[]>`
      SELECT COALESCE(SUM(i."unitPrice" * i.quantity), 0)::float8 AS sold, COALESCE(SUM(i."unitPrice" * i.quantity) FILTER (WHERE s.cost > 0), 0)::float8 AS covered
      FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id LEFT JOIN "OrderStock" s ON s."orderItemId" = i.id AND s.state = 'CONSUMED'
      WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${SOLD_AT} >= ${range.start} AND ${SOLD_AT} < ${range.end}`,
    prisma.expense.aggregate({ where: { restaurantId, status: "PENDING_APPROVAL", date: { gte: range.start, lt: range.end } }, _count: true, _sum: { amount: true } }),
    prisma.inventorySettings.findUnique({ where: { restaurantId }, select: { enabled: true } }),
  ]);
  const covered = percent(cover.covered, cover.sold);
  const gaps: (Gap | false)[] = [
    !stock?.enabled && pnl.cogs === 0 && { key: "NO_STOCK", text: "Stock tracking is off, so ingredient costs are not known." },
    covered !== null && covered < 99 && !(!stock?.enabled && pnl.cogs === 0) && { key: "MISSING_COST", text: `Ingredient costs are known for ${Math.round(covered)}% of the food sold.` },
    pnl.netSales > 0 && pnl.expenseRows.every((r) => r.code === ACCOUNT.wastage || r.code === ACCOUNT.deliveryCosts) && { key: "NO_EXPENSES", text: "No approved expenses, such as rent or bills, are recorded in this period." },
    pnl.netSales > 0 && pnl.labour === 0 && { key: "NO_WAGES", text: "No approved wages are recorded in this period." },
    pending._count > 0 && { key: "PENDING", text: `${pending._count} expense${pending._count === 1 ? " is" : "s are"} waiting for approval and not counted yet.` },
  ];
  return gaps.filter((g): g is Gap => !!g);
}

const waiting = new Map<string, Promise<unknown>>();
const running = new Map<string, Promise<unknown>>();
/** One page asks for several periods at once. They share a sync, but never one that has already begun, because it may miss the newest record. */
export function freshLedger(restaurantId: string): Promise<unknown> {
  const shared = waiting.get(restaurantId);
  if (shared) return shared;
  const next = (async () => {
    await (running.get(restaurantId) ?? Promise.resolve()).catch(() => undefined);
    waiting.delete(restaurantId);
    const own = syncLedger(restaurantId);
    running.set(restaurantId, own);
    try { await own; } finally { if (running.get(restaurantId) === own) running.delete(restaurantId); }
  })();
  waiting.set(restaurantId, next);
  return next;
}

/** Profit for a range, and whether the figure can be relied on as the final one. */
export async function profitOf(restaurantId: string, range: Range, timeZone: string) {
  await freshLedger(restaurantId);
  const [{ rows, opened, booksFrom }, accounts] = await Promise.all([bookRows(restaurantId, range, timeZone), accountsOf(restaurantId)]);
  const pnl = pnlOf(rows, accounts);
  return { pnl, rows, accounts, opened, booksFrom, gaps: await profitGaps(restaurantId, range, pnl) };
}

/** Sales, cost and profit per day, for charts. */
export function dailyProfit(rows: readonly BookRow[], accounts: Accounts) {
  return new Map([...Map.groupBy(rows, (r) => r.day)].map(([day, own]) => [day, pnlOf(own, accounts)]));
}

export interface Check { name: string; analytics: number; other: number; source: string; difference: number; ok: boolean; note: string | null }

/** Compares the analytics with what the other parts of the app say about the same days. */
export async function reconcile(restaurantId: string, range: Range, timeZone: string): Promise<{ opened: boolean; checks: Check[] }> {
  await freshLedger(restaurantId);
  const settings = await settingsOf(restaurantId);
  const accounts = await accountsOf(restaurantId);
  const [rows, unbooked, byHand, book, [stock], [money], expenses] = await Promise.all([
    salesRows(restaurantId, range, timeZone), unbookedRows(restaurantId, range, timeZone), dailyTotals(restaurantId, range.start, range.end, timeZone, true), settings?.activatedAt ? balances(restaurantId, range) : null,
    prisma.$queryRaw<{ used: number; waste: number }[]>`
      SELECT COALESCE(-SUM(SIGN(quantity) * cost) FILTER (WHERE type = 'CONSUMPTION'), 0)::float8 AS used, COALESCE(-SUM(SIGN(quantity) * cost) FILTER (WHERE type = 'WASTAGE'), 0)::float8 AS waste
      FROM "StockMovement" WHERE "restaurantId" = ${restaurantId} AND "createdAt" >= ${range.start} AND "createdAt" < ${range.end}`,
    prisma.$queryRaw<{ taken: number }[]>`
      SELECT COALESCE(SUM(amount), 0)::float8 AS taken FROM "Payment" WHERE "restaurantId" = ${restaurantId} AND status IN ('SUCCEEDED', 'REFUNDED') AND "createdAt" >= ${range.start} AND "createdAt" < ${range.end}`,
    prisma.expense.aggregate({ where: { restaurantId, status: "APPROVED", date: { gte: range.start, lt: range.end } }, _sum: { amount: true } }),
  ]);
  // Entries made by hand and drawer counts exist only in the ledger, so they are added to the figures from the records.
  const facts = pnlOf([...unbooked, ...byHand], accounts);
  const sum = (key: "gross" | "discount" | "refund" | "net") => sumMoney(rows.map((r) => roundMoney(r[key])));
  const check = (name: string, analytics: number, other: number, source: string, note: string | null = null): Check => {
    const difference = roundMoney(analytics - other);
    return { name, analytics: roundMoney(analytics), other: roundMoney(other), source, difference, ok: Math.abs(difference) < 0.01 * Math.max(1, rows.length), note };
  };
  const checks = [check("Net sales by channel and hour", sum("net"), facts.netSales, "Order records")];
  if (book) {
    const pnl = profitAndLoss(book);
    const partial = settings?.startDate && settings.startDate > range.start ? `The books start on ${localDay(settings.startDate, timeZone)}.` : null;
    const locked = settings?.lockedThrough && settings.lockedThrough >= range.start ? "Part of this period is locked, so late records were booked on the next open day." : null;
    const manual = partial ?? locked ?? "A sale or bill that changed after it was booked explains a difference here.";
    checks.push(
      check("Gross sales", facts.grossSales, pnl.grossSales, "Finance ledger", manual), check("Discounts", facts.discounts, pnl.discounts, "Finance ledger", manual),
      check("Refunds", facts.salesReturns, pnl.salesReturns, "Finance ledger", manual), check("Ingredient cost", facts.cogs, pnl.cogs, "Finance ledger", manual),
      check("Operating expenses", facts.operatingExpenses, pnl.operatingExpenses, "Finance ledger", manual), check("Operating profit", facts.operatingProfit, pnl.operatingProfit, "Finance ledger", manual),
    );
  }
  checks.push(
    check("Ingredients used", facts.costRows.find((r) => r.code === ACCOUNT.ingredients)?.amount ?? 0, stock.used, "Inventory movements"),
    check("Wastage", facts.expenseRows.find((r) => r.code === ACCOUNT.wastage)?.amount ?? 0, stock.waste + (await lostBetweenBranches(restaurantId, range)), "Inventory movements"),
    check("Approved expenses", sumMoney(unbooked.filter((r) => r.code.startsWith("6") && ![ACCOUNT.wastage, ACCOUNT.cashShortage].includes(r.code as never)).flatMap((r) => [r.debit, -r.credit])) - await riderCost(restaurantId, range), Number(expenses._sum.amount ?? 0), "Expenses"),
  );
  const billed = sumMoney(rows.map((r) => roundMoney(r.net + r.tax + r.refund)));
  return { opened: !!book, checks: checks.concat([{ ...check("Billed to customers against money received", billed, money.taken, "Payments", "These differ when a bill is paid on another day, is still unpaid, or was paid in advance."), ok: true }]) };
}

async function lostBetweenBranches(restaurantId: string, range: Range) {
  if (!(await organizationReady())) return 0;
  const { _sum } = await prisma.branchEntry.aggregate({ where: { restaurantId, kind: "STOCK_LOSS", createdAt: { gte: range.start, lt: range.end } }, _sum: { value: true } });
  return Number(_sum.value ?? 0);
}

export async function riderCost(restaurantId: string, range: Range) {
  const { deliveryReady } = await import("@/services/delivery/ready");
  if (!(await deliveryReady())) return 0;
  const rows = await prisma.riderEarning.groupBy({ by: ["kind"], where: { restaurantId, status: { in: ["PENDING", "SETTLED"] }, kind: { not: "TIP" }, createdAt: { gte: range.start, lt: range.end } }, _sum: { amount: true } });
  return sumMoney(rows.map((r) => (r.kind === "DEDUCTION" ? -1 : 1) * Number(r._sum.amount ?? 0)));
}
