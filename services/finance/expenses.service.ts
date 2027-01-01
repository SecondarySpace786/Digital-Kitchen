import "server-only";
import type { Expense, Prisma } from "@prisma/client";
import { z } from "zod";
import type { Recurrence } from "@prisma/client";
import { isOwner } from "@/lib/access";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { sumMoney, toMinor } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { recordStaffActivitySafe } from "@/lib/activity";
import { action, id, money, optionalDate, optionalId, optionalText, positive, text, type Actor, type Resource } from "./context";
import { settingsOf } from "./ledger.service";

const STEP: Record<Recurrence, (date: Date, every: number) => void> = {
  DAILY: (d, n) => d.setUTCDate(d.getUTCDate() + n),
  WEEKLY: (d, n) => d.setUTCDate(d.getUTCDate() + 7 * n),
  MONTHLY: (d, n) => d.setUTCMonth(d.getUTCMonth() + n),
  QUARTERLY: (d, n) => d.setUTCMonth(d.getUTCMonth() + 3 * n),
  YEARLY: (d, n) => d.setUTCFullYear(d.getUTCFullYear() + n),
};

/** Creates drafts for schedules that have come due. Running it twice adds nothing. */
export async function raiseRecurring(restaurantId: string, now = new Date()) {
  const due = await prisma.recurringExpense.findMany({ where: { restaurantId, isActive: true, nextDate: { lte: now } } });
  for (const plan of due) {
    const dates: Date[] = [];
    const next = new Date(plan.nextDate);
    while (next <= now && dates.length < 36) {
      dates.push(new Date(next));
      STEP[plan.frequency](next, plan.every);
    }
    await prisma.expense.createMany({
      data: dates.map((date) => ({
        restaurantId, recurringId: plan.id, date, dueDate: date, status: "DRAFT" as const,
        title: plan.title, categoryCode: plan.categoryCode, amount: plan.amount, payee: plan.payee,
      })),
      skipDuplicates: true,
    });
    await prisma.recurringExpense.update({ where: { id: plan.id }, data: { nextDate: next } });
  }
}

export function expenseState(e: { status: string; amount: unknown; paidAmount: unknown; dueDate: Date | null }, now = new Date()) {
  if (e.status !== "APPROVED") return e.status;
  if (toMinor(e.paidAmount) >= toMinor(e.amount)) return "PAID";
  if (e.dueDate && e.dueDate < now) return "OVERDUE";
  return toMinor(e.paidAmount) > 0 ? "PARTIALLY_PAID" : "APPROVED";
}

export async function categoriesOf(restaurantId: string) {
  return prisma.financeAccount.findMany({
    where: { restaurantId, type: { in: ["EXPENSE", "COGS", "ASSET"] }, isActive: true, isCash: false, code: { notIn: ["1200", "1300", "5000", "5200", "6900", "6910"] } },
    select: { code: true, name: true },
    orderBy: { code: "asc" },
  });
}

async function assertCategory(restaurantId: string, code: string) {
  if (!(await categoriesOf(restaurantId)).some((c) => c.code === code)) throw new NotFoundError("Choose an expense category.");
}

async function assertOpen(restaurantId: string, date: Date) {
  const locked = (await settingsOf(restaurantId))?.lockedThrough;
  if (locked && date <= locked) throw new ConflictError("That date is in a closed accounting period.");
}

async function find(actor: Actor, expenseId: string) {
  const expense = await prisma.expense.findFirst({ where: { id: expenseId, restaurantId: actor.restaurantId } });
  if (!expense) throw new NotFoundError("Expense not found.");
  return expense;
}

/** Changes an expense only if nobody else changed or paid it since it was read. */
async function claim(expense: Expense, data: Prisma.ExpenseUncheckedUpdateManyInput) {
  const { count } = await prisma.expense.updateMany({
    where: { id: expense.id, status: expense.status, amount: expense.amount, paidAmount: expense.paidAmount },
    data,
  });
  if (!count) throw new ConflictError("Someone else just changed this expense. Refresh and try again.");
}

const log = (actor: Actor, what: string) =>
  recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: what, entityType: "Finance" });

async function list(actor: Actor) {
  const restaurantId = actor.restaurantId;
  await raiseRecurring(restaurantId);
  // Without the finance view, people see only what they asked for themselves.
  const own = actor.permissions["finance.view"] || isOwner(actor.role) ? {} : { submittedById: actor.userId };
  const [rows, recurring, categories, accounts] = await Promise.all([
    prisma.expense.findMany({ where: { restaurantId, ...own }, orderBy: { date: "desc" }, take: 1000, include: { payments: true } }),
    prisma.recurringExpense.findMany({ where: { restaurantId }, orderBy: { nextDate: "asc" } }),
    categoriesOf(restaurantId),
    prisma.financeAccount.findMany({ where: { restaurantId, isCash: true, isActive: true }, select: { code: true, name: true } }),
  ]);
  const name = new Map(categories.map((c) => [c.code, c.name]));
  return {
    categories,
    accounts,
    expenses: rows.map((e) => ({
      ...e,
      amount: Number(e.amount),
      paidAmount: Number(e.paidAmount),
      remaining: sumMoney([e.amount, -Number(e.paidAmount)]),
      category: name.get(e.categoryCode) ?? e.categoryCode,
      state: expenseState(e),
      payments: e.payments.map((p) => ({ id: p.id, amount: Number(p.amount), paidAt: p.paidAt, paidBy: p.paidBy, accountCode: p.accountCode })),
    })),
    recurring: recurring.map((r) => ({ ...r, amount: Number(r.amount), category: name.get(r.categoryCode) ?? r.categoryCode })),
  };
}

const details = z.object({
  id: optionalId,
  title: text.min(2, "Give the expense a title."),
  categoryCode: z.string().min(1, "Choose a category."),
  amount: positive.pipe(z.number().max(100_000_000)),
  date: z.iso.date("Choose the expense date."),
  dueDate: optionalDate,
  payee: optionalText,
  invoiceNumber: optionalText,
  department: optionalText,
  notes: optionalText,
  draft: z.boolean().default(false),
});

export const expensesResource: Resource = {
  permission: "finance.submit",
  read: list,
  actions: {
    save: action("finance.submit", details, async (actor, { id: expenseId, draft, date, ...input }) => {
      await assertCategory(actor.restaurantId, input.categoryCode);
      const when = new Date(date);
      await assertOpen(actor.restaurantId, when);
      const data = { ...input, date: when, status: draft ? ("DRAFT" as const) : ("PENDING_APPROVAL" as const) };
      if (expenseId) {
        const current = await find(actor, expenseId);
        if (!["DRAFT", "PENDING_APPROVAL", "REJECTED"].includes(current.status)) throw new ConflictError("An approved expense cannot be edited. Reverse it instead.");
        // Whoever changes a colleague's request may not approve it as well.
        if (current.submittedById !== actor.userId && !isOwner(actor.role)) throw new ForbiddenError("Only the person who asked for this, or the owner, can change it.");
        await claim(current, { ...data, decisionNote: null });
      } else {
        await prisma.expense.create({ data: { ...data, restaurantId: actor.restaurantId, submittedById: actor.userId, submittedBy: actor.name } });
      }
      await log(actor, `${expenseId ? "Updated" : "Submitted"} expense "${input.title}"`);
      return { pending: !draft };
    }),
    decide: action("finance.approve", z.object({ id, approve: z.boolean(), note: optionalText }), async (actor, input) => {
      const expense = await find(actor, input.id);
      if (!["DRAFT", "PENDING_APPROVAL"].includes(expense.status)) throw new ConflictError("This expense has already been decided.");
      if (!isOwner(actor.role)) {
        if (expense.submittedById === actor.userId) throw new ForbiddenError("Someone else must approve your own request.");
        const limit = Number((await settingsOf(actor.restaurantId))?.managerApprovalLimit ?? 0);
        if (input.approve && Number(expense.amount) > limit) throw new ForbiddenError(`Above your approval limit of ${limit}. Ask the owner.`);
      }
      if (!input.approve && !input.note) throw new ConflictError("Give a reason for rejecting.");
      await claim(expense, { status: input.approve ? "APPROVED" : "REJECTED", approvedBy: actor.name, decidedAt: new Date(), decisionNote: input.note });
      await log(actor, `${input.approve ? "Approved" : "Rejected"} expense "${expense.title}"`);
    }),
    pay: action("finance.post", z.object({ id, amount: positive, accountCode: z.string().min(1, "Choose where the money comes from.") }), async (actor, input) => {
      const account = await prisma.financeAccount.findFirst({ where: { restaurantId: actor.restaurantId, code: input.accountCode, isCash: true } });
      if (!account) throw new NotFoundError("Payment account not found.");
      await prisma.$transaction(async (db) => {
        // The conditional update is what stops two clicks paying one bill twice.
        const expense = await db.expense.findFirst({ where: { id: input.id, restaurantId: actor.restaurantId, status: "APPROVED" } });
        if (!expense) throw new ConflictError("Only approved expenses can be paid.");
        const paid = sumMoney([expense.paidAmount, input.amount]);
        if (toMinor(paid) > toMinor(expense.amount)) throw new ConflictError("That is more than is still owed.");
        const claimed = await db.expense.updateMany({ where: { id: expense.id, paidAmount: expense.paidAmount }, data: { paidAmount: paid } });
        if (!claimed.count) throw new ConflictError("This bill changed. Refresh and try again.");
        await db.expensePayment.create({
          data: { restaurantId: actor.restaurantId, expenseId: expense.id, accountCode: input.accountCode, amount: input.amount, paidBy: actor.name },
        });
      });
      await log(actor, "Recorded an expense payment");
    }),
    reverse: action("finance.post", z.object({ id, note: text.min(3, "Give a reason.") }), async (actor, input) => {
      const expense = await find(actor, input.id);
      if (expense.status !== "APPROVED" || Number(expense.paidAmount) > 0) throw new ConflictError("Only an approved, unpaid expense can be reversed.");
      await claim(expense, { status: "REVERSED", decisionNote: input.note });
      await log(actor, `Reversed expense "${expense.title}"`);
    }),
    saveRecurring: action(
      "finance.approve",
      z.object({
        title: text.min(2), categoryCode: z.string().min(1), amount: positive, payee: optionalText,
        frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"]), every: z.coerce.number().int().min(1).max(36).default(1),
        nextDate: z.iso.date("Choose the first date."),
      }),
      async (actor, { nextDate, ...input }) => {
        await assertCategory(actor.restaurantId, input.categoryCode);
        await prisma.recurringExpense.create({ data: { ...input, nextDate: new Date(nextDate), restaurantId: actor.restaurantId } });
        await log(actor, `Scheduled recurring expense "${input.title}"`);
      },
    ),
    stopRecurring: action("finance.approve", z.object({ id }), async (actor, input) => {
      await prisma.recurringExpense.updateMany({ where: { id: input.id, restaurantId: actor.restaurantId }, data: { isActive: false } });
    }),
    category: action("finance.approve", z.object({ name: text.min(2), amount: money.optional() }), async (actor, input) => {
      const last = await prisma.financeAccount.findFirst({ where: { restaurantId: actor.restaurantId, code: { startsWith: "7" } }, orderBy: { code: "desc" } });
      await prisma.financeAccount.create({
        data: { restaurantId: actor.restaurantId, code: String(Number(last?.code ?? 6999) + 1), name: input.name, type: "EXPENSE" },
      });
    }),
  },
};
