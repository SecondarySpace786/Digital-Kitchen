import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { financeAlerts } from "@/lib/finance/alerts";
import { ACCOUNT } from "@/lib/finance/accounts";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { forecast } from "@/lib/finance/planning";
import { balanceSheet, cashFlow, natural, profitAndLoss, trialBalance } from "@/lib/finance/statements";
import { recoveryAction } from "@/lib/cx/complaints";
import { prisma } from "@/lib/prisma";
import { seesPay } from "@/lib/access";
import { action, optionalDate, periodOf, profileOf, type Actor, type Resource } from "./context";
import { CHANNELS } from "@/lib/analytics/channels";
import { salesRows } from "@/services/analytics/facts.service";
import { cxReady } from "@/services/cx/ready";
import { deliveryReady } from "@/services/delivery/ready";
import { DISCOUNT_GROUPS, discountParts, splitDiscounts } from "./promotions";
import { balances, cashMoves, dailyTotals, ensureChart, inLedger, pendingPostings, settingsOf, syncLedger } from "./ledger.service";
import { budgetRows, menuProfitability, payables, receivables } from "./analysis.service";

const MAX_LEDGER_LINES = 20_000;

const change = (now: number, before: number) => (before ? percent(now - before, Math.abs(before)) : null);

async function activated(restaurantId: string) {
  return !!(await settingsOf(restaurantId))?.activatedAt;
}

async function statementsFor(restaurantId: string, start: Date, end: Date) {
  const [within, upTo, before, moves] = await Promise.all([
    balances(restaurantId, { start, end }),
    balances(restaurantId, { end }),
    balances(restaurantId, { end: start }),
    cashMoves(restaurantId, start, end),
  ]);
  const opening = sumMoney(before.filter((b) => b.isCash).map(natural));
  return { within, upTo, pnl: profitAndLoss(within), sheet: balanceSheet(upTo), trial: trialBalance(upTo), flow: cashFlow(opening, moves) };
}

function trendOf(rows: Awaited<ReturnType<typeof dailyTotals>>) {
  const days = new Map<string, { day: string; sales: number; cogs: number; expenses: number; labour: number }>();
  for (const row of rows) {
    const day = days.get(row.day) ?? { day: row.day, sales: 0, cogs: 0, expenses: 0, labour: 0 };
    if (row.type === "INCOME") day.sales = sumMoney([day.sales, row.credit, -row.debit]);
    if (row.type === "COGS") day.cogs = sumMoney([day.cogs, row.debit, -row.credit]);
    if (row.type === "EXPENSE") day.expenses = sumMoney([day.expenses, row.debit, -row.credit]);
    if (row.code === ACCOUNT.salaries || row.code === ACCOUNT.bonuses) day.labour = sumMoney([day.labour, row.debit, -row.credit]);
    days.set(row.day, day);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export async function financeOverview(actor: Actor, query: URLSearchParams) {
  const restaurantId = actor.restaurantId;
  const { period, profile } = await periodOf(actor, query);
  if (!(await syncLedger(restaurantId))) return { activated: false as const };

  const now = new Date();
  const historyStart = startOfDay(addDays(localDay(now, profile.timezone), -60), profile.timezone);
  const [current, previous, trend, history, owed, due, dishes, budgets, pending, dueSoon, shortages, missing, collected, byType, supplierSpend] =
    await Promise.all([
      statementsFor(restaurantId, period.start, period.end),
      balances(restaurantId, period.previous).then(profitAndLoss),
      dailyTotals(restaurantId, period.start, period.end, profile.timezone),
      dailyTotals(restaurantId, historyStart, now, profile.timezone),
      receivables(restaurantId),
      payables(restaurantId),
      menuProfitability(restaurantId, period.start, period.end),
      budgetRows(restaurantId),
      prisma.expense.count({ where: { restaurantId, status: "PENDING_APPROVAL" } }),
      prisma.expense.count({ where: { restaurantId, status: "APPROVED", dueDate: { gte: now, lte: new Date(now.getTime() + 7 * 86_400_000) }, paidAmount: 0 } }),
      prisma.cashSession.findMany({ where: { restaurantId, approvedBy: null, closedAt: { not: null } }, select: { expected: true, counted: true } }),
      prisma.stockMovement.count({ where: { restaurantId, type: "CONSUMPTION", cost: 0, createdAt: { gte: period.start, lt: period.end } } }),
      prisma.payment.groupBy({ by: ["method"], where: { restaurantId, status: "SUCCEEDED", createdAt: { gte: period.start, lt: period.end } }, _sum: { amount: true } }),
      salesRows(restaurantId, period, profile.timezone),
      prisma.supplierPayment.findMany({ where: { restaurantId, kind: "PAYMENT", paidAt: { gte: period.start, lt: period.end } }, select: { amount: true, supplier: { select: { name: true } } } }),
    ]);

  const { pnl, sheet, within, upTo, flow } = current;
  const at = (code: string) => natural(upTo.find((b) => b.code === code)!);
  const cashAccounts = upTo.filter((b) => b.isCash);
  const wastage = natural(within.find((b) => b.code === ACCOUNT.wastage)!);
  const daily = trendOf(history);
  const suppliers = new Map<string, number>();
  for (const p of supplierSpend) suppliers.set(p.supplier.name, sumMoney([suppliers.get(p.supplier.name) ?? 0, p.amount]));
  const ranked = dishes.filter((d) => d.totalProfit !== null && d.quantity > 0).sort((a, b) => b.totalProfit! - a.totalProfit!);
  const point = (label: string, value: number) => ({ label, value });

  return {
    activated: true as const,
    name: profile.name,
    currency: profile.currency,
    period: { key: period.key, from: period.from, to: period.to },
    updatedAt: now,
    kpis: {
      netSales: { value: pnl.netSales, change: change(pnl.netSales, previous.netSales) },
      operatingExpenses: { value: pnl.operatingExpenses, change: change(pnl.operatingExpenses, previous.operatingExpenses) },
      grossProfit: { value: pnl.grossProfit, change: change(pnl.grossProfit, previous.grossProfit) },
      netProfit: { value: pnl.netProfit, change: change(pnl.netProfit, previous.netProfit) },
    },
    pnl,
    position: {
      cash: sumMoney(cashAccounts.filter((b) => b.code !== ACCOUNT.bank).map(natural)),
      bank: at(ACCOUNT.bank),
      inventory: at(ACCOUNT.inventory),
      supplierPayables: at(ACCOUNT.payable),
      receivables: sumMoney(owed.map((r) => r.remaining)),
      tax: at(ACCOUNT.tax),
      tips: at(ACCOUNT.tips),
      outstandingBills: sumMoney([at(ACCOUNT.bills), at(ACCOUNT.salariesPayable), at(ACCOUNT.riderPayable)]),
    },
    trend: trendOf(trend),
    flow,
    balanced: sheet.balanced,
    charts: {
      expenses: pnl.expenseRows.map((r) => point(r.name, r.amount)).sort((a, b) => b.value - a.value),
      methods: collected.map((c) => point(c.method.replaceAll("_", " "), Number(c._sum.amount ?? 0))),
      orderTypes: [...Map.groupBy(byType, (r) => r.channel)].map(([channel, rows]) => point(CHANNELS[channel], sumMoney(rows.map((r) => r.net)))),
      suppliers: [...suppliers].map(([label, value]) => point(label, value)).sort((a, b) => b.value - a.value).slice(0, 8),
      bestDishes: ranked.slice(0, 5).map((d) => point(d.name, d.totalProfit!)),
      worstDishes: ranked.slice(-5).reverse().map((d) => point(d.name, d.totalProfit!)),
      budgets: budgets.map((b) => ({ label: b.name, value: b.spent, other: b.amount })),
    },
    forecasts: [7, 30, 90].map((days) =>
      forecast(daily.map((d) => ({ revenue: d.sales, expenses: sumMoney([d.cogs, d.expenses]) })), sumMoney(cashAccounts.map(natural)), days),
    ),
    alerts: financeAlerts({
      netProfit: pnl.netProfit, netSales: pnl.netSales, previousNetSales: previous.netSales, netMargin: pnl.netMargin, wastage,
      overduePayables: due.filter((r) => r.kind === "Supplier" && r.overdue > 0).length,
      overdueReceivables: owed.filter((r) => r.days > 0).length,
      pendingExpenses: pending, billsDueSoon: dueSoon,
      cashShortages: shortages.filter((s) => Number(s.counted) < Number(s.expected)).length,
      budgetsOver: budgets.filter((b) => b.state === "OVER").length,
      missingCosts: missing,
      lossMakingDishes: dishes.filter((d) => d.kind === "Loss making").length,
      balanced: sheet.balanced,
    }),
  };
}

export const overviewResource: Resource = { permission: "finance.view", read: financeOverview };

export const statementsResource: Resource = {
  permission: "finance.reports",
  async read(actor, query) {
    if (!(await syncLedger(actor.restaurantId))) return { activated: false as const };
    const { period, profile } = await periodOf(actor, query);
    const { pnl, sheet, trial, flow } = await statementsFor(actor.restaurantId, period.start, period.end);
    return { activated: true as const, currency: profile.currency, name: profile.name, period: { from: period.from, to: period.to }, pnl, sheet, trial, flow };
  },
};

type Cell = string | number;
interface Table { columns: string[]; rows: Cell[][] }

const money = (rows: { name: string; amount: number }[]): Cell[][] => rows.map((r) => [r.name, r.amount]);
const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? "";

interface Scope { restaurantId: string; start: Date; end: Date; timezone: string }

const between = (s: Scope) => ({ gte: s.start, lt: s.end });

async function salesTable(s: Scope, group: (day: string) => string): Promise<Table> {
  const groups = Map.groupBy(await salesRows(s.restaurantId, s, s.timezone), (row) => group(row.day));
  return {
    columns: ["Period", "Orders", "Gross sales", "Discounts", "Refunds", "Net sales", "Tax"],
    rows: [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, list]) => [
      key, list.reduce((n, r) => n + r.orders, 0), ...(["gross", "discount", "refund", "net", "tax"] as const).map((k) => sumMoney(list.map((r) => r[k]))),
    ]),
  };
}

const weekOf = (d: string) => `Week of ${addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7))}`;
const statement = (s: Scope) => statementsFor(s.restaurantId, s.start, s.end);

const REPORTS: Record<string, { title: string; build: (s: Scope) => Promise<Table> }> = {
  daily_sales: { title: "Daily Sales", build: (s) => salesTable(s, (d) => d) },
  weekly_sales: { title: "Weekly Sales", build: (s) => salesTable(s, weekOf) },
  monthly_sales: { title: "Monthly Sales", build: (s) => salesTable(s, (d) => d.slice(0, 7)) },
  annual: { title: "Annual Financial", build: (s) => salesTable(s, (d) => d.slice(0, 4)) },
  profit_loss: {
    title: "Profit and Loss",
    async build(s) {
      const { pnl } = await statement(s);
      return { columns: ["Line", "Amount"], rows: [
        ...money(pnl.sales), ["Gross sales", pnl.grossSales], ["Discounts", -pnl.discounts], ["Sales returns", -pnl.salesReturns],
        ["Net sales", pnl.netSales], ...money(pnl.costRows), ["Cost of goods sold", pnl.cogs], ["Gross profit", pnl.grossProfit],
        ...money(pnl.expenseRows), ["Operating expenses", pnl.operatingExpenses], ["Operating profit", pnl.operatingProfit],
        ["Other income", pnl.otherIncome], ["Income tax", -pnl.incomeTax], ["Net profit", pnl.netProfit],
      ] };
    },
  },
  cash_flow: {
    title: "Cash Flow",
    async build(s) {
      const { flow } = await statement(s);
      return { columns: ["Line", "Amount"], rows: [
        ["Opening cash", flow.opening], ["Operating activities", flow.operating], ["Investing activities", flow.investing],
        ["Financing activities", flow.financing], ["Net movement", flow.net], ["Closing cash", flow.closing],
      ] };
    },
  },
  balance_sheet: {
    title: "Balance Sheet",
    async build(s) {
      const { sheet } = await statement(s);
      return { columns: ["Line", "Amount"], rows: [
        ...money(sheet.assets), ["Total assets", sheet.totalAssets], ...money(sheet.liabilities), ["Total liabilities", sheet.totalLiabilities],
        ...money(sheet.equity), ["Total equity", sheet.totalEquity],
      ] };
    },
  },
  trial_balance: {
    title: "Trial Balance",
    async build(s) {
      const { trial } = await statement(s);
      return { columns: ["Code", "Account", "Debit", "Credit"], rows: [...trial.rows.map((r) => [r.code, r.name, r.debit, r.credit]), ["", "Total", trial.debit, trial.credit]] };
    },
  },
  ledger: {
    title: "General Ledger",
    async build(s) {
      const lines = await prisma.journalLine.findMany({
        where: { entry: { restaurantId: s.restaurantId, date: between(s) } },
        include: { entry: true, account: true },
        orderBy: [{ account: { code: "asc" } }, { entry: { date: "asc" } }],
        take: MAX_LEDGER_LINES + 1,
      });
      // A ledger that stops halfway would not balance, and nobody would see why.
      if (lines.length > MAX_LEDGER_LINES) throw new AppError(`This period has more than ${MAX_LEDGER_LINES.toLocaleString("en-US")} ledger lines. Choose a shorter period.`, 422, "PERIOD_TOO_LONG");
      return { columns: ["Account", "Date", "Description", "Reference", "Debit", "Credit"], rows: lines.map((l) => [
        `${l.account.code} ${l.account.name}`, localDay(l.entry.date, s.timezone), l.entry.description, l.entry.sourceKey, Number(l.debit), Number(l.credit),
      ]) };
    },
  },
  expenses: {
    title: "Expenses",
    async build(s) {
      const rows = await prisma.expense.findMany({ where: { restaurantId: s.restaurantId, date: between(s) }, orderBy: { date: "asc" } });
      return { columns: ["Date", "Title", "Payee", "Status", "Amount", "Paid"], rows: rows.map((e) => [day(e.date), e.title, e.payee ?? "", e.status, Number(e.amount), Number(e.paidAmount)]) };
    },
  },
  inventory_value: {
    title: "Inventory Valuation",
    async build(s) {
      const rows = await prisma.ingredient.findMany({ where: { restaurantId: s.restaurantId }, include: { batches: true }, orderBy: { name: "asc" } });
      return { columns: ["Ingredient", "On hand", "Unit", "Value"], rows: rows.map((i) => [
        i.name, roundMoney(i.batches.reduce((n, b) => n + Number(b.remaining), 0)), i.baseUnit,
        sumMoney(i.batches.map((b) => Number(b.remaining) * Number(b.unitCost))),
      ]) };
    },
  },
  food_cost: {
    title: "Food Cost",
    async build(s) {
      const days = trendOf(await dailyTotals(s.restaurantId, s.start, s.end, s.timezone));
      return { columns: ["Day", "Sales", "Cost of goods", "Food cost %"], rows: days.map((d) => [d.day, d.sales, d.cogs, percent(d.cogs, d.sales) ?? ""]) };
    },
  },
  menu_profit: {
    title: "Menu Profitability",
    async build(s) {
      const rows = await menuProfitability(s.restaurantId, s.start, s.end);
      return { columns: ["Dish", "Price", "Est. cost", "Margin %", "Sold", "Revenue", "Est. profit", "Class"], rows: rows.map((r) => [
        r.name, r.price, r.cost ?? "Missing", r.margin ?? "", r.quantity, r.revenue, r.totalProfit ?? "", r.kind,
      ]) };
    },
  },
  supplier_outstanding: {
    title: "Supplier and Bill Outstanding",
    async build(s) {
      return { columns: ["Type", "Name", "Total", "Paid", "Remaining", "Overdue", "Ageing"], rows: (await payables(s.restaurantId)).map((r) => [r.kind, r.name, r.amount, r.paid, r.remaining, r.overdue, r.bucket]) };
    },
  },
  customer_outstanding: {
    title: "Customer Outstanding",
    async build(s) {
      return { columns: ["Bill", "Customer", "Total", "Paid", "Remaining", "Ageing"], rows: (await receivables(s.restaurantId)).map((r) => [r.orderNumber, r.name ?? "", r.total, r.paid, r.remaining, r.bucket]) };
    },
  },
  salary: {
    title: "Salary Cost",
    async build(s) {
      const rows = await prisma.expense.findMany({ where: { restaurantId: s.restaurantId, status: "APPROVED", categoryCode: { in: [ACCOUNT.salaries, ACCOUNT.bonuses] }, date: between(s) }, orderBy: { date: "asc" } });
      return { columns: ["Date", "Employee / title", "Department", "Amount", "Paid"], rows: rows.map((e) => [day(e.date), e.payee ?? e.title, e.department ?? "", Number(e.amount), Number(e.paidAmount)]) };
    },
  },
  rider_cash: {
    title: "Rider Cash and Settlements",
    async build(s) {
      const [cash, settlements] = (await deliveryReady())
        ? await Promise.all([
            prisma.riderCash.findMany({ where: { restaurantId: s.restaurantId, createdAt: between(s) }, orderBy: { createdAt: "asc" }, include: { rider: { select: { name: true } } } }),
            prisma.riderSettlement.findMany({ where: { restaurantId: s.restaurantId, approvedAt: between(s), earningsPaid: { gt: 0 } }, orderBy: { approvedAt: "asc" }, include: { rider: { select: { name: true } } } }),
          ])
        : [[], []];
      const rows = [
        ...cash.map((c) => ({ at: c.createdAt, rider: c.rider.name, what: c.kind, amount: Number(c.amount), note: c.note ?? "" })),
        ...settlements.map((x) => ({ at: x.approvedAt!, rider: x.rider.name, what: "EARNINGS PAID", amount: Number(x.earningsPaid), note: x.number })),
      ].sort((a, b) => a.at.getTime() - b.at.getTime());
      return { columns: ["Date", "Rider", "What", "Amount", "Note"], rows: rows.map((r) => [day(r.at), r.rider, r.what.toLowerCase().replaceAll("_", " "), r.amount, r.note]) };
    },
  },
  drawer: {
    title: "Cash Drawer",
    async build(s) {
      const rows = await prisma.cashSession.findMany({ where: { restaurantId: s.restaurantId, openedAt: between(s) }, orderBy: { openedAt: "asc" } });
      return { columns: ["Opened", "Cashier", "Float", "Expected", "Counted", "Difference", "Reason"], rows: rows.map((r) => [
        day(r.openedAt), r.cashierName, Number(r.openingFloat), Number(r.expected ?? 0), Number(r.counted ?? 0),
        r.counted === null ? "" : sumMoney([r.counted, -Number(r.expected)]), r.reason ?? "",
      ]) };
    },
  },
  tax: {
    title: "Tax Summary",
    async build(s) {
      const { within, upTo } = await statement(s);
      const tax = within.find((b) => b.code === ACCOUNT.tax)!;
      return { columns: ["Line", "Amount"], rows: [["Collected on sales", tax.credit], ["Paid or reversed", tax.debit], ["Payable now", natural(upTo.find((b) => b.code === ACCOUNT.tax)!)]] };
    },
  },
  refunds: {
    title: "Refunds",
    async build(s) {
      const [full, partial] = await Promise.all([
        prisma.payment.findMany({ where: { restaurantId: s.restaurantId, status: "REFUNDED", updatedAt: between(s) }, include: { order: { select: { orderNumber: true } } } }),
        (await cxReady())
          ? prisma.paymentRefund.findMany({ where: { restaurantId: s.restaurantId, createdAt: between(s) }, include: { payment: { select: { method: true, order: { select: { orderNumber: true } } } } } })
          : [],
      ]);
      const rows = [
        ...full.map((p) => ({ at: p.updatedAt, bill: p.order.orderNumber, method: p.method, reason: "Whole payment", amount: Number(p.amount) })),
        ...partial.map((r) => ({ at: r.createdAt, bill: r.payment.order.orderNumber, method: r.payment.method, reason: r.reason, amount: Number(r.amount) })),
      ].sort((a, b) => a.at.getTime() - b.at.getTime());
      return { columns: ["Date", "Bill", "Method", "Reason", "Amount"], rows: rows.map((r) => [day(r.at), r.bill, r.method, r.reason, r.amount]) };
    },
  },
  compensation: {
    title: "Service Recovery",
    async build(s) {
      const rows = (await cxReady())
        ? await prisma.serviceRecovery.findMany({ where: { restaurantId: s.restaurantId, status: "COMPLETED", value: { gt: 0 }, completedAt: between(s) }, orderBy: { completedAt: "asc" }, include: { complaint: { select: { reference: true } } } })
        : [];
      return { columns: ["Date", "Complaint", "Compensation", "Approved by", "Value"], rows: rows.map((r) => [day(r.completedAt!), r.complaint.reference, recoveryAction(r.type)?.label ?? r.type, r.reviewedByName ?? "", Number(r.value)]) };
    },
  },
  discounts: {
    title: "Discounts",
    async build(s) {
      const rows = await prisma.order.findMany({ where: { restaurantId: s.restaurantId, discountAmount: { gt: 0 }, createdAt: between(s) }, select: { id: true, orderNumber: true, createdAt: true, subtotal: true, discountAmount: true } });
      const reasons = Map.groupBy(await discountParts(rows.map((o) => o.id)), (p) => p.orderId);
      return { columns: ["Date", "Bill", "Reason", "Subtotal", "Discount"], rows: rows.map((o) => [day(o.createdAt), o.orderNumber, reasons.get(o.id)?.map((p) => p.label).join(", ") ?? "", Number(o.subtotal), Number(o.discountAmount)]) };
    },
  },
  promotions: {
    title: "Promotions and Loyalty",
    async build(s) {
      const orders = await prisma.order.findMany({ where: { restaurantId: s.restaurantId, status: { in: ["SERVED", "COMPLETED"] }, createdAt: between(s) }, select: { id: true } });
      const used = Map.groupBy((await discountParts(orders.map((o) => o.id))).filter((p) => p.group === "promotion"), (p) => `${p.kind}\n${p.label}`);
      const rows = [...used.values()].map((list): Cell[] => [list[0].kind, list[0].label, list.length, sumMoney(list.map((p) => p.amount)), sumMoney(list.map((p) => p.delivery))]);
      return { columns: ["Kind", "Promotion", "Times used", "Discount", "Delivery fee waived"], rows: rows.sort((a, b) => Number(b[3]) - Number(a[3])) };
    },
  },
  wastage: {
    title: "Wastage",
    async build(s) {
      const rows = await prisma.wastage.findMany({ where: { restaurantId: s.restaurantId, createdAt: between(s) }, include: { ingredient: { select: { name: true } } } });
      return { columns: ["Date", "Ingredient", "Reason", "Cost"], rows: rows.map((w) => [day(w.createdAt), w.ingredient.name, w.reason, Number(w.cost)]) };
    },
  },
  budgets: {
    title: "Budget Performance",
    async build(s) {
      return { columns: ["Budget", "Account", "From", "To", "Budget", "Spent", "Remaining", "Used %"], rows: (await budgetRows(s.restaurantId)).map((b) => [b.name, b.account, b.from, b.to, b.amount, b.spent, b.remaining, b.used]) };
    },
  },
  daily_closing: {
    title: "Daily Closing",
    async build(s) {
      const [{ pnl, flow, within }, discounts, orders, sessions] = await Promise.all([
        statement(s),
        splitDiscounts(s.restaurantId, between(s)),
        prisma.order.count({ where: { restaurantId: s.restaurantId, status: { in: ["SERVED", "COMPLETED"] }, createdAt: between(s) } }),
        prisma.cashSession.findMany({ where: { restaurantId: s.restaurantId, openedAt: between(s) }, orderBy: { openedAt: "asc" } }),
      ]);
      const credit = (code: string) => within.find((b) => b.code === code)!.credit;
      const cash = within.find((b) => b.code === ACCOUNT.drawer)!;
      const closed = sessions.filter((x) => x.closedAt);
      return { columns: ["Line", "Value"], rows: [
        ["Opening cash", Number(sessions[0]?.openingFloat ?? 0)], ["Orders", orders], ["Gross sales", pnl.grossSales], ["Discounts", pnl.discounts],
        ...Object.entries(DISCOUNT_GROUPS).flatMap(([key, label]): Cell[][] => (discounts[key as keyof typeof discounts] ? [[`Discounts: ${label}`, discounts[key as keyof typeof discounts]]] : [])),
        ["Refunds", pnl.salesReturns], ["Net collections", flow.inflow], ["Tax collected", credit(ACCOUNT.tax)], ["Tips collected", credit(ACCOUNT.tips)],
        ["Cash received", cash.debit], ["Digital received", sumMoney(within.filter((b) => b.isCash && b.code !== ACCOUNT.drawer && b.code !== ACCOUNT.cash).map((b) => b.debit))],
        ["Expenses", pnl.operatingExpenses], ["Expected closing cash", sumMoney(closed.map((x) => x.expected))],
        ["Actual closing cash", sumMoney(closed.map((x) => x.counted))], ["Difference", sumMoney(closed.map((x) => Number(x.counted) - Number(x.expected)))],
        ["Gross profit", pnl.grossProfit], ["Net profit", pnl.netProfit], ["Closed by", closed.map((x) => x.closedBy).filter(Boolean).join(", ")],
      ] };
    },
  },
};

export const reportsResource: Resource = {
  permission: "finance.reports",
  async read(actor, query) {
    await syncLedger(actor.restaurantId);
    const { period, profile } = await periodOf(actor, query);
    const open = Object.entries(REPORTS).filter(([key]) => key !== "salary" || seesPay(actor));
    const list = open.map(([value, r]) => ({ value, label: r.title }));
    const chosen = open.find(([key]) => key === query.get("report"))?.[1] ?? REPORTS.profit_loss;
    const table = await chosen.build({ restaurantId: actor.restaurantId, start: period.start, end: period.end, timezone: profile.timezone });
    return { list, title: chosen.title, name: profile.name, currency: profile.currency, period: { from: period.from, to: period.to }, generatedAt: new Date(), ...table };
  },
};

/** What activating would add to the books. Writes nothing that stays. */
async function preview(restaurantId: string, since: Date) {
  await cxReady();
  return inLedger(restaurantId, async (db) => {
    const pending = await pendingPostings(db, restaurantId, since);
    const groups = new Map<string, { type: string; records: number; amount: number }>();
    for (const p of pending) {
      const group = groups.get(p.sourceType) ?? { type: p.sourceType, records: 0, amount: 0 };
      group.records += 1;
      group.amount = sumMoney([group.amount, ...p.lines.map((l) => l.debit)]);
      groups.set(p.sourceType, group);
    }
    const uncosted = await db.stockMovement.count({ where: { restaurantId, type: "CONSUMPTION", cost: 0, createdAt: { gte: since } } });
    return { groups: [...groups.values()], uncosted };
  });
}

export const settingsResource: Resource = {
  permission: "finance.settings",
  async read(actor, query) {
    const settings = await settingsOf(actor.restaurantId);
    const profile = await profileOf(actor);
    const since = /^\d{4}-\d{2}-\d{2}$/.test(query.get("since") ?? "") ? startOfDay(query.get("since")!, profile.timezone) : new Date(0);
    return {
      currency: profile.currency,
      activatedAt: settings?.activatedAt ?? null,
      startDate: settings?.startDate ?? null,
      lockedThrough: settings?.lockedThrough ?? null,
      managerApprovalLimit: Number(settings?.managerApprovalLimit ?? 25_000),
      preview: settings?.activatedAt ? null : await preview(actor.restaurantId, since),
    };
  },
  actions: {
    activate: action("finance.settings", z.object({ since: optionalDate }), async (actor, input) => {
      const restaurantId = actor.restaurantId;
      const { timezone } = await profileOf(actor);
      const startDate = input.since ? startOfDay(input.since.toISOString().slice(0, 10), timezone) : null;
      await inLedger(restaurantId, async (db) => {
        await ensureChart(db, restaurantId);
        await db.financeSettings.upsert({
          where: { restaurantId },
          create: { restaurantId, activatedAt: new Date(), startDate },
          update: { activatedAt: new Date(), startDate },
        });
      });
      await syncLedger(restaurantId);
    }),
    save: action(
      "finance.settings",
      z.object({ lockedThrough: optionalDate, managerApprovalLimit: z.coerce.number().min(0).max(100_000_000) }),
      async (actor, input) => {
        const { timezone } = await profileOf(actor);
        if (!(await activated(actor.restaurantId))) return;
        await syncLedger(actor.restaurantId);
        const lockedThrough = input.lockedThrough
          ? new Date(startOfDay(addDays(input.lockedThrough.toISOString().slice(0, 10), 1), timezone).getTime() - 1)
          : null;
        await prisma.financeSettings.update({ where: { restaurantId: actor.restaurantId }, data: { lockedThrough, managerApprovalLimit: input.managerApprovalLimit } });
      },
    ),
  },
};
