import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ACCOUNT, CHART_OF_ACCOUNTS } from "@/lib/finance/accounts";
import { roundMoney } from "@/lib/finance/money";
import {
  cancelledRefund, expenseBill, expensePayment, POSTABLE_MOVEMENTS, receipt, refund, reverse, sale, stockMovement, supplierOpening,
  supplierPayment, type Line, type Posting, lateDiscount, partRefund, riderCash, riderEarning, riderPayout, branchOpening, branchValue } from "@/lib/finance/posting";
import { organizationReady, organizationReadyIn, organizationReadyNow } from "@/services/organization/ready";
import { cxReady, cxReadyNow } from "@/services/cx/ready";
import { deliveryReadyIn } from "@/services/delivery/ready";
import type { Balance, CashMove } from "@/lib/finance/statements";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient;

export const settingsOf = (restaurantId: string) => prisma.financeSettings.findUnique({ where: { restaurantId } });

export async function ensureChart(db: Db, restaurantId: string) {
  await db.financeAccount.createMany({
    data: CHART_OF_ACCOUNTS.map((a) => ({ ...a, restaurantId, isSystem: true })),
    skipDuplicates: true,
  });
}

/** Ids of records that have no journal entry yet. */
async function unposted(db: Db, restaurantId: string, sourceType: string, table: string, where: Prisma.Sql) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT s.id FROM ${Prisma.raw(`"${table}"`)} s
    WHERE ${where} AND NOT EXISTS (
      SELECT 1 FROM "JournalEntry" j WHERE j."restaurantId" = ${restaurantId} AND j."sourceKey" = ${`${sourceType}:`} || s.id
    )`;
  return { id: { in: rows.map((r) => r.id) } };
}

/** Cash riders hold and the pay they earn. Earnings paid through salaries are booked with the payroll instead. */
async function riderPostings(db: Db, find: (type: string, table: string, extra: Prisma.Sql) => Promise<{ id: { in: string[] } }>, paymentIds: string[], since: Date) {
  if (!(await deliveryReadyIn(db))) return { held: new Set<string>(), postings: [] as Posting[] };
  const rider = { select: { name: true } } as const;
  const held = await db.riderCash.findMany({ where: { paymentId: { in: paymentIds } }, select: { paymentId: true } });
  const cash = await db.riderCash.findMany({ where: await find("RIDER_CASH", "RiderCash", Prisma.sql`s.kind <> 'COLLECTED' AND s."createdAt" >= ${since}`), include: { rider } });
  const earned = await db.riderEarning.findMany({ where: await find("RIDER_EARNING", "RiderEarning", Prisma.sql`s.status IN ('PENDING', 'SETTLED') AND s.amount <> 0 AND s."createdAt" >= ${since}`), include: { rider } });
  const paid = await db.riderSettlement.findMany({ where: await find("RIDER_PAYOUT", "RiderSettlement", Prisma.sql`s."approvedAt" >= ${since} AND s."earningsPaid" > 0`), include: { rider } });
  return {
    held: new Set(held.map((h) => h.paymentId!)),
    postings: [
      ...cash.flatMap((c) => riderCash({ ...c, date: c.createdAt, rider: c.rider.name }) ?? []),
      ...earned.map((e) => riderEarning({ ...e, date: e.createdAt, rider: e.rider.name })),
      ...paid.map((s) => riderPayout({ ...s, date: s.approvedAt!, paid: s.earningsPaid, rider: s.rider.name })),
    ],
  };
}

/** Whether the food had been served when the money went back. */
const soldBy = (order: { status: string; servedAt: Date | null; completedAt: Date | null; updatedAt: Date }, at: Date) =>
  (order.status === "SERVED" || order.status === "COMPLETED") && (order.servedAt ?? order.completedAt ?? order.updatedAt) <= at;

/** Refunds booked as sales returns whose order was cancelled later, which already took the whole sale out. */
const cancelledRefunds = (db: Db, restaurantId: string) => db.$queryRaw<{ id: string; date: Date; returns: Prisma.Decimal; tax: Prisma.Decimal }[]>`
  SELECT j.id, o."updatedAt" AS date, SUM(l.debit - l.credit) FILTER (WHERE a.code = ${ACCOUNT.salesReturns}) AS returns, COALESCE(SUM(l.debit - l.credit) FILTER (WHERE a.code = ${ACCOUNT.tax}), 0) AS tax
  FROM "JournalEntry" j JOIN "JournalLine" l ON l."entryId" = j.id JOIN "FinanceAccount" a ON a.id = l."accountId"
  LEFT JOIN "Payment" p ON j."sourceType" = 'REFUND' AND p.id = j."sourceId"
  ${cxReadyNow() ? Prisma.sql`LEFT JOIN "PaymentRefund" f ON j."sourceType" = 'PAYMENT_REFUND' AND f.id = j."sourceId"` : Prisma.sql`CROSS JOIN (SELECT NULL::text AS "orderId") f`}
  JOIN "Order" o ON o.id = COALESCE(p."orderId", f."orderId") AND o.status::text = 'CANCELLED'
  WHERE j."restaurantId" = ${restaurantId} AND j."sourceType" IN ('REFUND', 'PAYMENT_REFUND')
    AND NOT EXISTS (SELECT 1 FROM "JournalEntry" x WHERE x."restaurantId" = ${restaurantId} AND x."sourceKey" = 'REFUND_CANCELLED:' || j.id)
  GROUP BY j.id, o."updatedAt" HAVING SUM(l.debit - l.credit) FILTER (WHERE a.code = ${ACCOUNT.salesReturns}) > 0`;

/** Turns every business record not yet in the books into a balanced posting. */
export async function pendingPostings(db: Db, restaurantId: string, since: Date): Promise<Posting[]> {
  const own = Prisma.sql`s."restaurantId" = ${restaurantId}`;
  const find = (type: string, table: string, extra: Prisma.Sql) =>
    unposted(db, restaurantId, type, table, Prisma.sql`${own} AND ${extra}`);
  const served = Prisma.sql`s.status::text IN ('SERVED', 'COMPLETED') AND COALESCE(s."servedAt", s."completedAt", s."updatedAt") >= ${since}`;
  const paid = Prisma.sql`s.status::text IN ('SUCCEEDED', 'REFUNDED') AND s."createdAt" >= ${since}`;
  const order = { select: { orderNumber: true, totalAmount: true, taxAmount: true, status: true, servedAt: true, completedAt: true, updatedAt: true } } as const;

  const orders = await db.order.findMany({ where: await find("ORDER", "Order", served) });
  const payments = await db.payment.findMany({ where: await find("PAYMENT", "Payment", paid), include: { order } });
  const refunds = await db.payment.findMany({
    where: await find("REFUND", "Payment", Prisma.sql`s.status::text = 'REFUNDED' AND s."createdAt" >= ${since}`),
    include: { order },
  });
  const movements = await db.stockMovement.findMany({
    where: await find("STOCK", "StockMovement", Prisma.sql`s.type::text IN (${Prisma.join(POSTABLE_MOVEMENTS)}) AND s.cost <> 0 AND s."createdAt" >= ${since}`),
    include: { ingredient: { select: { name: true } } },
  });
  const supplierPayments = await db.supplierPayment.findMany({
    where: await find("SUPPLIER_PAYMENT", "SupplierPayment", Prisma.sql`s.kind::text = 'PAYMENT' AND s.amount > 0 AND s."paidAt" >= ${since}`),
    include: { supplier: { select: { name: true } } },
  });
  const suppliers = await db.supplier.findMany({ where: await find("SUPPLIER_OPENING", "Supplier", Prisma.sql`s."openingBalance" <> 0`) });
  const expenses = await db.expense.findMany({ where: await find("EXPENSE", "Expense", Prisma.sql`s.status::text = 'APPROVED' AND s.date >= ${since}`) });
  const expensePayments = await db.expensePayment.findMany({
    where: await find("EXPENSE_PAYMENT", "ExpensePayment", Prisma.sql`s."paidAt" >= ${since}`),
    include: { expense: { select: { categoryCode: true, title: true } } },
  });

  const partRefunds = cxReadyNow()
    ? await db.paymentRefund.findMany({
        where: await find("PAYMENT_REFUND", "PaymentRefund", Prisma.sql`s."createdAt" >= ${since}`),
        include: { payment: { select: { method: true, order } } },
      })
    : [];
  const lateDiscounts = cxReadyNow()
    ? await db.serviceRecovery.findMany({
        where: await find("RECOVERY_DISCOUNT", "ServiceRecovery", Prisma.sql`s.status = 'COMPLETED' AND jsonb_typeof(s.adjustment) = 'object' AND s."completedAt" >= ${since}`),
      })
    : [];
  const discounted = await db.order.findMany({ where: { id: { in: lateDiscounts.flatMap((r) => r.orderId ?? []) } }, select: { id: true, orderNumber: true } });

  const between = (await organizationReadyIn(db))
    ? await db.branchEntry.findMany({ where: await find("BRANCH", "BranchEntry", Prisma.sql`TRUE`) })
    : [];
  // A restored backup can bring back a list of accounts without the one that was used.
  const codes = new Set(between.some((e) => e.accountCode) ? (await db.financeAccount.findMany({ where: { restaurantId }, select: { code: true } })).map((a) => a.code) : []);

  const riders = await riderPostings(db, find, payments.map((p) => p.id), since);

  return [
    ...riders.postings,
    ...between.flatMap((e) => {
      const entry = { ...e, accountCode: e.accountCode && codes.has(e.accountCode) ? e.accountCode : null };
      return (e.createdAt < since ? branchOpening({ ...entry, date: since }) : branchValue({ ...entry, date: e.createdAt })) ?? [];
    }),
    ...(await cancelledRefunds(db, restaurantId)).map(cancelledRefund),
    ...orders.map((o) => sale({ ...o, date: o.servedAt ?? o.completedAt ?? o.updatedAt })),
    ...payments.map((p) => receipt({ ...p, date: p.createdAt, orderNumber: p.order.orderNumber, withRider: riders.held.has(p.id) })),
    ...refunds.map((p) => refund({ ...p, date: p.updatedAt, orderNumber: p.order.orderNumber, orderTotal: p.order.totalAmount, orderTax: p.order.taxAmount, sold: soldBy(p.order, p.updatedAt) })),
    ...partRefunds.map(({ payment, ...r }) => partRefund({ ...r, date: r.createdAt, method: payment.method, orderNumber: payment.order.orderNumber, orderTotal: payment.order.totalAmount, orderTax: payment.order.taxAmount, sold: soldBy(payment.order, r.createdAt) })),
    ...lateDiscounts.map((r) => lateDiscount({
      ...(r.adjustment as { discount: number; tax: number; service: number; total: number }),
      id: r.id, date: r.completedAt!, orderNumber: discounted.find((o) => o.id === r.orderId)?.orderNumber ?? "",
    })),
    ...movements.flatMap((m) => stockMovement({ ...m, date: m.createdAt, ingredient: m.ingredient.name }) ?? []),
    ...supplierPayments.map((p) => supplierPayment({ ...p, date: p.paidAt, supplier: p.supplier.name })),
    ...suppliers.map((s) => supplierOpening({ ...s, date: s.createdAt > since ? s.createdAt : since })),
    ...expenses.map(expenseBill),
    ...expensePayments.map((p) => expensePayment({ ...p, date: p.paidAt, categoryCode: p.expense.categoryCode, title: p.expense.title })),
  ];
}

interface NewEntry {
  sourceKey: string;
  sourceType: string;
  sourceId?: string | null;
  date: Date;
  description: string;
  lines: Line[];
  createdBy?: string | null;
  approvedBy?: string | null;
  reversalOfId?: string | null;
}

export async function insertEntries(db: Db, restaurantId: string, entries: NewEntry[]) {
  if (!entries.length) return;
  const accounts = await db.financeAccount.findMany({ where: { restaurantId }, select: { id: true, code: true } });
  const idOf = new Map(accounts.map((a) => [a.code, a.id]));
  const rows = entries.map(({ lines, ...entry }) => ({ entry: { ...entry, id: randomUUID(), restaurantId }, lines }));
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    await db.journalEntry.createMany({ data: chunk.map((r) => r.entry) });
    await db.journalLine.createMany({
      data: chunk.flatMap((r) =>
        r.lines.map((line) => {
          const accountId = idOf.get(line.account);
          if (!accountId) throw new ConflictError(`Account ${line.account} does not exist.`);
          return { entryId: r.entry.id, accountId, debit: line.debit, credit: line.credit };
        }),
      ),
    });
  }
}

/** Serialises writers of one restaurant's books, so nothing is posted twice. */
export async function inLedger<T>(restaurantId: string, work: (db: Db) => Promise<T>) {
  return prisma.$transaction(
    async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${restaurantId}))`;
      return work(db);
    },
    { maxWait: 20_000, timeout: 280_000 },
  );
}

/** Entries are never edited. A closed period receives late records on its first open day. */
export const openDate = (date: Date, lockedThrough: Date | null) =>
  lockedThrough && date <= lockedThrough ? new Date(lockedThrough.getTime() + 1000) : date;

/** Entries whose source was cancelled or reversed, and have not been undone yet. */
async function voided(db: Db, restaurantId: string) {
  return db.$queryRaw<{ id: string }[]>`
    SELECT j.id FROM "JournalEntry" j
    LEFT JOIN "Order" o ON j."sourceType" = 'ORDER' AND o.id = j."sourceId"
    LEFT JOIN "Expense" x ON j."sourceType" = 'EXPENSE' AND x.id = j."sourceId"
    WHERE j."restaurantId" = ${restaurantId} AND (o.status::text = 'CANCELLED' OR x.status::text = 'REVERSED')
      AND NOT EXISTS (SELECT 1 FROM "JournalEntry" r WHERE r."reversalOfId" = j.id)`;
}

export async function reversalOf(db: Db, restaurantId: string, ids: string[], date: Date, by: string) {
  const originals = await db.journalEntry.findMany({
    where: { id: { in: ids }, restaurantId },
    include: { lines: { include: { account: { select: { code: true } } } } },
  });
  return originals.map((e) => ({
    sourceKey: `REVERSAL:${e.id}`, sourceType: "REVERSAL", sourceId: e.sourceId, date, createdBy: by,
    description: `Reversal of: ${e.description}`, reversalOfId: e.id,
    lines: reverse(e.lines.map((l) => ({ account: l.account.code, debit: Number(l.debit), credit: Number(l.credit) }))),
  }));
}

/** Brings the books up to date. Does nothing until finance is activated. */
export async function syncLedger(restaurantId: string) {
  const settings = await settingsOf(restaurantId);
  if (!settings?.activatedAt) return false;
  await Promise.all([cxReady(), organizationReady()]);
  await inLedger(restaurantId, async (db) => {
    // Books opened before branches existed get the account for them on first use.
    if (organizationReadyNow() && (await db.branchEntry.findFirst({ where: { restaurantId }, select: { id: true } }))) await ensureChart(db, restaurantId);
    const pending = await pendingPostings(db, restaurantId, settings.startDate ?? new Date(0));
    await insertEntries(db, restaurantId, pending.map((p) => ({ ...p, date: openDate(p.date, settings.lockedThrough) })));
    const stale = (await voided(db, restaurantId)).map((r) => r.id);
    if (stale.length) await insertEntries(db, restaurantId, await reversalOf(db, restaurantId, stale, openDate(new Date(), settings.lockedThrough), "System"));
  });
  return true;
}

/** Debit and credit totals per account for entries in a date range. */
export async function balances(restaurantId: string, range: { start?: Date; end?: Date } = {}): Promise<Balance[]> {
  const [accounts, sums] = await Promise.all([
    prisma.financeAccount.findMany({ where: { restaurantId }, orderBy: { code: "asc" } }),
    prisma.journalLine.groupBy({
      by: ["accountId"],
      where: { entry: { restaurantId, date: { gte: range.start, lt: range.end } } },
      _sum: { debit: true, credit: true },
    }),
  ]);
  const byId = new Map(sums.map((s) => [s.accountId, s._sum]));
  return accounts.map((a) => ({
    code: a.code, name: a.name, type: a.type, isCash: a.isCash,
    debit: Number(byId.get(a.id)?.debit ?? 0), credit: Number(byId.get(a.id)?.credit ?? 0),
  }));
}

/** Per local day and account, for trend charts. */
export async function dailyTotals(restaurants: string | readonly string[], start: Date, end: Date, timeZone: string, byHandOnly = false) {
  const rows = await prisma.$queryRaw<{ restaurantId: string; day: string; code: string; type: Balance["type"]; debit: Prisma.Decimal; credit: Prisma.Decimal }[]>`
    SELECT e."restaurantId", to_char((e.date AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
           a.code, a.type::text AS type, SUM(l.debit) AS debit, SUM(l.credit) AS credit
    FROM "JournalLine" l
    JOIN "JournalEntry" e ON e.id = l."entryId"
    JOIN "FinanceAccount" a ON a.id = l."accountId"
    WHERE e."restaurantId" = ANY(${typeof restaurants === "string" ? [restaurants] : [...restaurants]}::text[]) AND e.date >= ${start} AND e.date < ${end}
      ${byHandOnly ? Prisma.sql`AND (e."sourceType" IN ('MANUAL', 'DRAWER', 'DRAWER_COUNT') OR (e."sourceType" = 'REVERSAL' AND EXISTS (SELECT 1 FROM "JournalEntry" m WHERE m."sourceType" IN ('MANUAL', 'DRAWER', 'DRAWER_COUNT') AND e."sourceKey" = 'REVERSAL:' || m.id)))` : Prisma.empty}
    GROUP BY 1, 2, 3, 4 ORDER BY 2`;
  return rows.map((r) => ({ ...r, debit: Number(r.debit), credit: Number(r.credit) }));
}

/** One row per entry that touched cash or a bank, for the cash flow statement. */
export async function cashMoves(restaurantId: string, start: Date, end: Date): Promise<CashMove[]> {
  const rows = await prisma.$queryRaw<{ amount: Prisma.Decimal; against: string[] | null }[]>`
    SELECT SUM(CASE WHEN a."isCash" THEN l.debit - l.credit ELSE 0 END) AS amount,
           array_agg(a.code) FILTER (WHERE NOT a."isCash") AS against
    FROM "JournalEntry" e
    JOIN "JournalLine" l ON l."entryId" = e.id
    JOIN "FinanceAccount" a ON a.id = l."accountId"
    WHERE e."restaurantId" = ${restaurantId} AND e.date >= ${start} AND e.date < ${end}
    GROUP BY e.id HAVING bool_or(a."isCash")`;
  return rows.map((r) => ({ amount: roundMoney(Number(r.amount)), against: r.against ?? [] }));
}
