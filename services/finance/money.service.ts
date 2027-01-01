import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { ACCOUNT } from "@/lib/finance/accounts";
import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";
import { lines } from "@/lib/finance/posting";
import { natural } from "@/lib/finance/statements";
import { startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { recordStaffActivitySafe } from "@/lib/activity";
import { action, id, optionalDate, periodOf, positive, profileOf, text, type Actor, type Resource } from "./context";
import { offlineCashWaiting } from "@/services/offline/waiting.service";
import { balances, inLedger, insertEntries, reversalOf, settingsOf, syncLedger } from "./ledger.service";

/** Each kind states which account gains (debit) and which gives (credit). `from`/`to` are chosen by the user. */
export const TRANSACTION_KINDS = {
  transfer: { label: "Transfer between accounts", debit: "to", credit: "from" },
  deposit: { label: "Deposit to bank", debit: "to", credit: "from" },
  capital: { label: "Owner investment", debit: "to", credit: ACCOUNT.capital },
  drawing: { label: "Owner withdrawal", debit: ACCOUNT.drawings, credit: "from" },
  loan: { label: "Loan received", debit: "to", credit: ACCOUNT.loans },
  repayment: { label: "Loan repayment", debit: ACCOUNT.loans, credit: "from" },
  income: { label: "Other income", debit: "to", credit: ACCOUNT.otherIncome },
  charge: { label: "Bank charge or fee", debit: "6500", credit: "from" },
  tips: { label: "Tips paid to staff", debit: ACCOUNT.tips, credit: "from" },
  tax: { label: "Tax paid", debit: ACCOUNT.tax, credit: "from" },
  opening: { label: "Opening balance", debit: "to", credit: ACCOUNT.openingEquity },
} as const;
export type TransactionKind = keyof typeof TRANSACTION_KINDS;

const log = (actor: Actor, what: string) =>
  recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: what, entityType: "Finance" });

async function cashAccounts(restaurantId: string) {
  const all = await balances(restaurantId);
  return all.filter((b) => b.isCash).map((b) => ({ code: b.code, name: b.name, incoming: b.debit, outgoing: b.credit, balance: natural(b) }));
}

const recordSchema = z.object({
  requestId: z.string().uuid().optional(),
  kind: z.enum(Object.keys(TRANSACTION_KINDS) as [TransactionKind, ...TransactionKind[]]),
  amount: positive,
  from: z.string().default(""),
  to: z.string().default(""),
  date: optionalDate,
  description: text.default(""),
});

export async function recordTransaction(actor: Actor, input: z.infer<typeof recordSchema>) {
  const restaurantId = actor.restaurantId;
  const kind = TRANSACTION_KINDS[input.kind];
  const cash = new Set((await prisma.financeAccount.findMany({ where: { restaurantId, isCash: true }, select: { code: true } })).map((a) => a.code));
  const side = (value: string) => {
    if (value !== "from" && value !== "to") return value;
    const chosen = input[value];
    if (!cash.has(chosen)) throw new ConflictError(`Choose the account the money goes ${value}.`);
    return chosen;
  };
  const [debit, credit] = [side(kind.debit), side(kind.credit)];
  if (debit === credit) throw new ConflictError("Choose two different accounts.");
  const settings = await settingsOf(restaurantId);
  const date = input.date ? startOfDay(input.date.toISOString().slice(0, 10), (await profileOf(actor)).timezone) : new Date();
  if (settings?.lockedThrough && date <= settings.lockedThrough) throw new ConflictError("That date is in a closed accounting period.");

  const sourceKey = `MANUAL:${input.requestId ?? randomUUID()}`;
  await inLedger(restaurantId, async (db) => {
    if (await db.journalEntry.findUnique({ where: { restaurantId_sourceKey: { restaurantId, sourceKey } } })) return;
    await insertEntries(db, restaurantId, [{
      sourceKey, sourceType: "MANUAL", date, createdBy: actor.name, approvedBy: actor.name,
      description: input.description || kind.label, lines: lines([debit, input.amount], [credit, -input.amount]),
    }]);
  });
  await log(actor, `${kind.label}: ${input.amount}`);
}

export const transactionsResource: Resource = {
  permission: "finance.reports",
  async read(actor, query) {
    await syncLedger(actor.restaurantId);
    const { period } = await periodOf(actor, query);
    const [entries, accounts] = await Promise.all([
      prisma.journalEntry.findMany({
        where: { restaurantId: actor.restaurantId, date: { gte: period.start, lt: period.end } },
        orderBy: { date: "desc" },
        take: 500,
        include: { lines: { include: { account: { select: { code: true, name: true } } } }, },
      }),
      cashAccounts(actor.restaurantId),
    ]);
    const reversed = new Set(entries.flatMap((e) => e.reversalOfId ?? []));
    return {
      period: { from: period.from, to: period.to },
      accounts,
      kinds: Object.entries(TRANSACTION_KINDS).map(([value, k]) => ({ value, label: k.label })),
      entries: entries.map((e) => ({
        id: e.id, date: e.date, description: e.description, type: e.sourceType, by: e.createdBy ?? "System",
        reversible: e.sourceType === "MANUAL" && !reversed.has(e.id),
        amount: sumMoney(e.lines.map((l) => l.debit)),
        lines: e.lines.map((l) => ({ account: l.account.name, debit: Number(l.debit), credit: Number(l.credit) })),
      })),
    };
  },
  actions: {
    record: action("finance.post", recordSchema, recordTransaction),
    reverse: action("finance.post", z.object({ id, reason: text.min(3, "Give a reason.") }), async (actor, input) => {
      await inLedger(actor.restaurantId, async (db) => {
        const entry = await db.journalEntry.findFirst({ where: { id: input.id, restaurantId: actor.restaurantId, sourceType: "MANUAL" } });
        if (!entry) throw new NotFoundError("Only manual transactions can be reversed here.");
        if (await db.journalEntry.findUnique({ where: { reversalOfId: entry.id } })) throw new ConflictError("Already reversed.");
        const [undo] = await reversalOf(db, actor.restaurantId, [entry.id], new Date(), actor.name);
        await insertEntries(db, actor.restaurantId, [{ ...undo, description: `${undo.description} (${input.reason})` }]);
      });
      await log(actor, `Reversed a transaction: ${input.reason}`);
    }),
    account: action("finance.post", z.object({ name: text.min(2) }), async (actor, input) => {
      const last = await prisma.financeAccount.findFirst({ where: { restaurantId: actor.restaurantId, code: { startsWith: "11" } }, orderBy: { code: "desc" } });
      await prisma.financeAccount.create({
        data: { restaurantId: actor.restaurantId, code: String(Number(last?.code ?? 1140) + 1), name: input.name, type: "ASSET", isCash: true },
      });
    }),
  },
};

/** What should be in the drawer: the float plus every movement since it was opened. */
async function expectedCash(restaurantId: string, session: { openingFloat: unknown; openedAt: Date; closedAt: Date | null }) {
  const moves = await prisma.journalLine.findMany({
    where: {
      account: { restaurantId, code: ACCOUNT.drawer },
      entry: { date: { gte: session.openedAt, lte: session.closedAt ?? undefined }, sourceType: { not: "DRAWER_COUNT" } },
    },
    select: { debit: true, credit: true },
  });
  const cashIn = sumMoney(moves.map((m) => m.debit));
  const cashOut = sumMoney(moves.map((m) => m.credit));
  return { cashIn, cashOut, expected: sumMoney([session.openingFloat, cashIn, -cashOut]) };
}

export const drawerResource: Resource = {
  permission: "finance.drawer",
  async read(actor) {
    await syncLedger(actor.restaurantId);
    const sessions = await prisma.cashSession.findMany({ where: { restaurantId: actor.restaurantId }, orderBy: { openedAt: "desc" }, take: 100 });
    const rows = await Promise.all(sessions.map(async (s) => {
      const live = s.closedAt ? null : await expectedCash(actor.restaurantId, s);
      return {
        ...s,
        openingFloat: Number(s.openingFloat),
        counted: s.counted === null ? null : Number(s.counted),
        expected: live ? live.expected : Number(s.expected),
        cashIn: live?.cashIn ?? null,
        cashOut: live?.cashOut ?? null,
        difference: s.counted === null ? null : sumMoney([s.counted, -Number(s.expected)]),
        mine: s.cashierId === actor.userId,
      };
    }));
    return { open: rows.find((r) => !r.closedAt) ?? null, sessions: rows.filter((r) => r.closedAt), restaurantId: actor.restaurantId, offlineCash: await offlineCashWaiting(actor.restaurantId) };
  },
  actions: {
    open: action("finance.drawer", z.object({ openingFloat: z.coerce.number().min(0).max(10_000_000) }), async (actor, input) => {
      await inLedger(actor.restaurantId, async (db) => {
        if (await db.cashSession.findFirst({ where: { restaurantId: actor.restaurantId, closedAt: null } })) throw new ConflictError("The drawer is already open.");
        await db.cashSession.create({ data: { restaurantId: actor.restaurantId, cashierId: actor.userId, cashierName: actor.name, openingFloat: input.openingFloat } });
      });
      await log(actor, `Opened the cash drawer with ${input.openingFloat}`);
    }),
    move: action("finance.drawer", z.object({ direction: z.enum(["in", "out", "drop"]), amount: positive, description: text.min(3, "Say what it is for.") }), async (actor, input) => {
      const other = input.direction === "drop" ? ACCOUNT.bank : ACCOUNT.cash;
      const [from, to] = input.direction === "in" ? [other, ACCOUNT.drawer] : [ACCOUNT.drawer, other];
      await syncLedger(actor.restaurantId);
      await recordTransaction(actor, { kind: "transfer", amount: input.amount, from, to, date: null, description: input.description });
    }),
    close: action(
      "finance.drawer",
      z.object({ counted: z.coerce.number().min(0).max(100_000_000), denominations: z.record(z.string(), z.coerce.number().int().min(0)).default({}), reason: text.default("") }),
      async (actor, input) => {
        await syncLedger(actor.restaurantId);
        const session = await prisma.cashSession.findFirst({ where: { restaurantId: actor.restaurantId, closedAt: null } });
        if (!session) throw new ConflictError("No drawer is open.");
        if (session.cashierId !== actor.userId && !actor.permissions["finance.post"] && actor.role !== "OWNER") {
          throw new ConflictError("Only the cashier on shift or a supervisor can close this drawer.");
        }
        const { expected } = await expectedCash(actor.restaurantId, session);
        const difference = fromMinor(toMinor(input.counted) - toMinor(expected));
        if (difference !== 0 && input.reason.length < 3) throw new ConflictError(`The count differs by ${difference}. Give a reason.`);
        await inLedger(actor.restaurantId, async (db) => {
          const closed = await db.cashSession.updateMany({
            where: { id: session.id, closedAt: null },
            data: { closedAt: new Date(), expected, counted: input.counted, denominations: input.denominations, reason: input.reason || null, closedBy: actor.name },
          });
          if (!closed.count) throw new ConflictError("This drawer was just closed.");
          if (difference !== 0) {
            await insertEntries(db, actor.restaurantId, [{
              sourceKey: `DRAWER:${session.id}`, sourceType: "DRAWER_COUNT", sourceId: session.id, date: new Date(), createdBy: actor.name,
              description: `Drawer ${difference > 0 ? "surplus" : "shortage"}: ${input.reason}`,
              lines: lines([ACCOUNT.drawer, difference], [ACCOUNT.cashShortage, -difference]),
            }]);
          }
        });
        await log(actor, `Closed the cash drawer (difference ${difference})`);
      },
    ),
    approve: action("finance.approve", z.object({ id }), async (actor, input) => {
      await prisma.cashSession.updateMany({
        where: { id: input.id, restaurantId: actor.restaurantId, closedAt: { not: null }, approvedBy: null, cashierId: actor.role === "OWNER" ? undefined : { not: actor.userId } },
        data: { approvedBy: actor.name },
      });
    }),
  },
};
