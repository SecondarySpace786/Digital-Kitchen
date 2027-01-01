import "server-only";
import { z } from "zod";
import { NotFoundError } from "@/lib/errors";
import { ACCOUNT } from "@/lib/finance/accounts";
import { percent, roundMoney, sumMoney, toMinor } from "@/lib/finance/money";
import { addDays, startOfDay } from "@/lib/finance/period";
import { ageing, budgetUse, suggestedPrice } from "@/lib/finance/planning";
import { natural } from "@/lib/finance/statements";
import { prisma } from "@/lib/prisma";
import { deliveryReady } from "@/services/delivery/ready";
import { supplierBalances } from "@/services/inventory/purchasing.service";
import { recipeSummaries } from "@/services/inventory/recipe.service";
import { action, id, periodOf, positive, profileOf, text, type Actor, type Resource } from "./context";
import { balances, syncLedger } from "./ledger.service";

/** Served bills that have not been paid in full. */
export async function receivables(restaurantId: string) {
  const orders = await prisma.$queryRaw<{ id: string; orderNumber: string; name: string | null; phone: string | null; total: number; paid: number; at: Date }[]>`
    SELECT o.id, o."orderNumber", COALESCE(c.name, o."guestName") AS name, c.phone,
           o."totalAmount"::float8 AS total, p.paid::float8 AS paid,
           COALESCE(o."servedAt", o."completedAt", o."updatedAt") AS at
    FROM "Order" o
    LEFT JOIN "Customer" c ON c.id = o."customerId"
    CROSS JOIN LATERAL (SELECT COALESCE(SUM(amount), 0) AS paid FROM "Payment" WHERE "orderId" = o.id AND status IN ('SUCCEEDED', 'REFUNDED')) p
    WHERE o."restaurantId" = ${restaurantId} AND o.status IN ('SERVED', 'COMPLETED') AND o."totalAmount" > p.paid
    ORDER BY at`;
  const bills = orders.map((o) => ({ ...o, remaining: sumMoney([o.total, -o.paid]), ...ageing(o.at) }));
  return [...bills, ...(await riderCashOwed(restaurantId))].filter((o) => toMinor(o.remaining) > 0);
}

/** Cash riders collected and have not handed in. */
async function riderCashOwed(restaurantId: string) {
  if (!(await deliveryReady())) return [];
  const riders = await prisma.deliveryRider.findMany({ where: { restaurantId, cash: { some: {} } }, select: { id: true, name: true, phone: true, cash: { select: { amount: true, createdAt: true }, orderBy: { createdAt: "asc" } } } });
  return riders.map((r) => {
    const total = sumMoney(r.cash.filter((c) => Number(c.amount) > 0).map((c) => c.amount));
    const paid = -sumMoney(r.cash.filter((c) => Number(c.amount) < 0).map((c) => c.amount)) || 0;
    // Money handed in settles the oldest collections first.
    let covered = toMinor(paid);
    const oldest = r.cash.filter((c) => Number(c.amount) > 0).find((c) => (covered -= toMinor(c.amount)) < 0);
    const at = oldest?.createdAt ?? r.cash.at(-1)!.createdAt;
    return { id: `rider:${r.id}`, orderNumber: "Rider cash", name: r.name, phone: r.phone, total, paid, at, remaining: sumMoney([total, -paid]), ...ageing(at) };
  });
}

/** Pay riders have earned and not received. */
async function riderPayOwed(restaurantId: string) {
  if (!(await deliveryReady())) return [];
  const riders = await prisma.deliveryRider.findMany({ where: { restaurantId, earnings: { some: { status: "PENDING" } } }, select: { id: true, name: true, earnings: { where: { status: "PENDING" }, select: { kind: true, amount: true } } } });
  return riders.map((r) => {
    const amount = sumMoney(r.earnings.map((e) => (e.kind === "DEDUCTION" ? -Number(e.amount) : Number(e.amount))));
    return { id: `rider:${r.id}`, kind: "Rider", name: r.name, reference: "Delivery earnings", amount, paid: 0, remaining: amount, overdue: 0, dueDate: null, ...ageing(null) };
  }).filter((r) => r.remaining > 0);
}

export async function payables(restaurantId: string) {
  const [suppliers, bills, riderPay] = await Promise.all([
    supplierBalances(restaurantId),
    prisma.expense.findMany({ where: { restaurantId, status: "APPROVED" }, orderBy: { dueDate: "asc" } }),
    riderPayOwed(restaurantId),
  ]);
  return [
    ...suppliers.filter((s) => s.outstanding > 0).map((s) => {
      const oldest = s.statement.find((line) => line.debit > 0)?.at ?? null;
      const due = s.overdue > 0 && oldest ? new Date(oldest.getTime() + s.paymentTermDays * 86_400_000) : null;
      return {
        id: s.id, kind: "Supplier", name: s.name, reference: "", amount: s.totalPurchases, paid: s.totalPaid,
        remaining: s.outstanding, overdue: s.overdue, dueDate: due, ...ageing(due),
      };
    }),
    ...bills
      .filter((e) => toMinor(e.amount) > toMinor(e.paidAmount))
      .map((e) => {
        const remaining = sumMoney([e.amount, -Number(e.paidAmount)]);
        return {
          id: e.id, kind: "Expense", name: e.payee ?? e.title, reference: e.invoiceNumber ?? e.title, amount: Number(e.amount),
          paid: Number(e.paidAmount), remaining, overdue: e.dueDate && e.dueDate < new Date() ? remaining : 0, dueDate: e.dueDate, ...ageing(e.dueDate),
        };
      }),
    ...riderPay,
  ];
}

export type DishClass = "Loss making" | "High sales, high profit" | "High sales, low profit" | "Low sales, high profit" | "Low sales, low profit" | "Missing cost";

/** The same day the books use: when it was served, else completed, else last changed. */
const soldIn = (during: { gte: Date; lt: Date }) => ({ OR: [{ servedAt: during }, { servedAt: null, completedAt: during }, { servedAt: null, completedAt: null, updatedAt: during }] });

/**
 * Cost here is an estimate at today's ingredient prices. What the period really
 * cost is the COGS in the profit and loss, taken from actual stock movements.
 */
export async function menuProfitability(restaurantId: string, start: Date, end: Date) {
  const [{ items, recipes }, sold] = await Promise.all([
    recipeSummaries(restaurantId),
    prisma.orderItem.findMany({
      where: { order: { restaurantId, status: { in: ["SERVED", "COMPLETED"] }, ...soldIn({ gte: start, lt: end }) }, menuItemId: { not: null } },
      select: { menuItemId: true, quantity: true, unitPrice: true, selectedVariant: true },
    }),
  ]);
  const categories = new Map((await prisma.menuCategory.findMany({ where: { restaurantId }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));

  const rows = items.flatMap((item) => {
    const sizes = item.variants.length ? item.variants.map((v) => ({ name: v.name, delta: Number(v.priceDelta) })) : [{ name: "", delta: 0 }];
    return sizes.map(({ name: variant, delta }) => {
      const recipe =
        recipes.find((r) => r.menuItemId === item.id && !r.modifierName && r.variantName === variant) ??
        recipes.find((r) => r.menuItemId === item.id && !r.modifierName && !r.variantName);
      const lines = sold.filter((s) => s.menuItemId === item.id && (!variant || (s.selectedVariant as { name?: string } | null)?.name === variant));
      const quantity = lines.reduce((s, l) => s + l.quantity, 0);
      const revenue = sumMoney(lines.map((l) => Number(l.unitPrice) * l.quantity));
      const price = Number(item.basePrice) + delta;
      const complete = !!recipe && recipe.lines.length > 0 && recipe.lines.every((l) => l.unitCost > 0);
      const cost = complete ? roundMoney(recipe.cost) : null;
      const packaging = recipe?.packagingCost ?? 0;
      return {
        id: `${item.id}:${variant}`, imageUrl: item.imageUrl, name: variant ? `${item.name} (${variant})` : item.name,
        category: categories.get(item.categoryId) ?? "", price, packaging,
        recipeCost: cost === null ? null : roundMoney(cost - packaging), cost,
        unitProfit: cost === null ? null : roundMoney(price - cost),
        margin: cost === null ? null : percent(price - cost, price),
        foodCost: cost === null ? null : percent(cost, price),
        quantity, revenue,
        totalProfit: cost === null ? null : roundMoney(revenue - cost * quantity),
      };
    });
  });

  const average = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const popular = average(rows.map((r) => r.quantity));
  const margin = average(rows.flatMap((r) => r.margin ?? []));
  return rows.map((r) => {
    let kind: DishClass = "Missing cost";
    if (r.unitProfit !== null && r.unitProfit < 0) kind = "Loss making";
    else if (r.margin !== null) kind = `${r.quantity >= popular ? "High" : "Low"} sales, ${r.margin >= margin ? "high" : "low"} profit` as DishClass;
    return { ...r, kind };
  });
}

export async function budgetRows(restaurantId: string) {
  const [budgets, profile] = await Promise.all([
    prisma.budget.findMany({ where: { restaurantId }, include: { account: true }, orderBy: { startDate: "desc" } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }),
  ]);
  return Promise.all(budgets.map(async (b) => {
    const from = b.startDate.toISOString().slice(0, 10);
    const to = b.endDate.toISOString().slice(0, 10);
    const start = startOfDay(from, profile.timezone);
    const end = startOfDay(addDays(to, 1), profile.timezone);
    // Inventory budgets track what was bought; every other account tracks what was booked to it.
    const own = (await balances(restaurantId, { start, end })).find((a) => a.code === b.account.code)!;
    const spent = b.account.code === ACCOUNT.inventory ? own.debit : natural(own);
    const elapsed = (Date.now() - start.getTime()) / (end.getTime() - start.getTime());
    return { id: b.id, name: b.name, account: b.account.name, from, to, amount: Number(b.amount), ...budgetUse(Number(b.amount), spent, Math.max(0, elapsed)) };
  }));
}

export const receivableResource: Resource = {
  permission: "finance.reports",
  async read(actor) {
    await syncLedger(actor.restaurantId);
    return { rows: await receivables(actor.restaurantId) };
  },
};

export const payableResource: Resource = {
  permission: "finance.reports",
  async read(actor) {
    await syncLedger(actor.restaurantId);
    return { rows: await payables(actor.restaurantId) };
  },
};

export const menuProfitResource: Resource = {
  permission: "finance.reports",
  async read(actor, query) {
    const { period } = await periodOf(actor, query);
    const target = Math.min(95, Math.max(0, Number(query.get("target") ?? 60)));
    const rows = await menuProfitability(actor.restaurantId, period.start, period.end);
    return {
      period: { from: period.from, to: period.to },
      target,
      rows: rows.map((r) => ({ ...r, suggested: r.cost === null ? null : suggestedPrice(r.cost, target) })),
    };
  },
};

export const budgetsResource: Resource = {
  permission: "finance.reports",
  async read(actor: Actor) {
    await syncLedger(actor.restaurantId);
    const [rows, accounts, profile] = await Promise.all([
      budgetRows(actor.restaurantId),
      prisma.financeAccount.findMany({
        where: { restaurantId: actor.restaurantId, OR: [{ type: { in: ["EXPENSE", "COGS"] } }, { code: ACCOUNT.inventory }] },
        select: { code: true, name: true },
        orderBy: { code: "asc" },
      }),
      profileOf(actor),
    ]);
    return { rows, accounts, currency: profile.currency };
  },
  actions: {
    save: action(
      "finance.settings",
      z.object({ name: text.min(2), accountCode: z.string().min(1, "Choose what to budget."), startDate: z.iso.date(), endDate: z.iso.date(), amount: positive })
        .refine((b) => b.endDate >= b.startDate, "The end date is before the start."),
      async (actor, { accountCode, startDate, endDate, ...input }) => {
        const account = await prisma.financeAccount.findFirst({ where: { restaurantId: actor.restaurantId, code: accountCode } });
        if (!account) throw new NotFoundError("Account not found.");
        await prisma.budget.create({
          data: { ...input, restaurantId: actor.restaurantId, accountId: account.id, startDate: new Date(startDate), endDate: new Date(endDate) },
        });
      },
    ),
    remove: action("finance.settings", z.object({ id }), async (actor, input) => {
      await prisma.budget.deleteMany({ where: { id: input.id, restaurantId: actor.restaurantId } });
    }),
  },
};
