import type { UserRole } from "@prisma/client";
import { canVisit, PAGE_RULES } from "@/lib/access";
import { roleAccess } from "@/lib/viewer";
import { understand } from "@/lib/ai/understand";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCOUNT, CHART_OF_ACCOUNTS } from "../lib/finance/accounts";
import { resolvePeriod } from "../lib/finance/period";
import { ageing, breakEven, budgetUse, forecast, suggestedPrice } from "../lib/finance/planning";
import { expenseBill, expensePayment, lines, receipt, refund, sale, stockMovement, supplierPayment, type Posting } from "../lib/finance/posting";
import { balanceSheet, cashFlow, profitAndLoss, trialBalance, type Balance } from "../lib/finance/statements";

const date = new Date("2026-03-10T10:00:00Z");

function balancesOf(postings: Pick<Posting, "lines">[]): Balance[] {
  return CHART_OF_ACCOUNTS.map((a) => {
    const own = postings.flatMap((p) => p.lines).filter((l) => l.account === a.code);
    return { code: a.code, name: a.name, type: a.type, isCash: !!a.isCash, debit: own.reduce((s, l) => s + l.debit, 0), credit: own.reduce((s, l) => s + l.credit, 0) };
  });
}

test("the reference month gives exactly the expected profit", () => {
  const entries = [
    { lines: lines([ACCOUNT.receivable, 500_000], [ACCOUNT.foodSales, -500_000]) },
    { lines: lines([ACCOUNT.discounts, 15_000], [ACCOUNT.receivable, -15_000]) },
    { lines: lines([ACCOUNT.salesReturns, 5_000], [ACCOUNT.receivable, -5_000]) },
    { lines: lines([ACCOUNT.ingredients, 180_000], [ACCOUNT.inventory, -180_000]) },
    { lines: lines(["6000", 150_000], [ACCOUNT.bills, -150_000]) },
  ];
  const result = profitAndLoss(balancesOf(entries));
  assert.deepEqual(
    [result.grossSales, result.discounts, result.salesReturns, result.netSales, result.cogs, result.grossProfit, result.operatingExpenses, result.netProfit, result.netMargin],
    [500_000, 15_000, 5_000, 480_000, 180_000, 300_000, 150_000, 150_000, 31.25],
  );
});

const order = { id: "o1", orderNumber: "A-1", date, totalAmount: 1210, taxAmount: 160, serviceCharge: 50, deliveryFee: 100, discountAmount: 100 };

test("a split, mixed payment with a tip collects once and keeps tips out of income", () => {
  const entries = [
    sale(order),
    receipt({ id: "p1", orderNumber: "A-1", date, method: "CASH", amount: 600, tipAmount: 50 }),
    receipt({ id: "p2", orderNumber: "A-1", date, method: "JAZZCASH", amount: 610, tipAmount: 0 }),
  ];
  const balances = balancesOf(entries);
  const pnl = profitAndLoss(balances);
  assert.equal(pnl.grossSales, 1150);
  assert.equal(pnl.netSales, 1050);
  const sheet = balanceSheet(balances);
  assert.equal(sheet.totalAssets, 1260);
  assert.equal(sheet.balanced, true);
  assert.equal(sheet.liabilities.find((r) => r.code === ACCOUNT.tips)?.amount, 50);
  assert.equal(trialBalance(balances).balanced, true);
});

test("a refund returns the money and its share of tax", () => {
  const entries = [
    sale(order),
    receipt({ id: "p1", orderNumber: "A-1", date, method: "CARD", amount: 1210, tipAmount: 0 }),
    refund({ id: "p1", orderNumber: "A-1", date, method: "CARD", amount: 1210, tipAmount: 0, orderTotal: 1210, orderTax: 160 }),
  ];
  const balances = balancesOf(entries);
  assert.equal(profitAndLoss(balances).salesReturns, 1050);
  assert.equal(balanceSheet(balances).totalAssets, 0);
});

test("money taken before serving is owed to the customer", () => {
  const sheet = balanceSheet(balancesOf([receipt({ id: "p1", orderNumber: "A-2", date, method: "CASH", amount: 500, tipAmount: 0 })]));
  assert.equal(sheet.totalLiabilities, 500);
  assert.equal(sheet.balanced, true);
});

test("buying stock is not a cost until it is used, and paying the supplier adds none", () => {
  const move = (type: "PURCHASE" | "CONSUMPTION" | "WASTAGE", quantity: number, cost: number) =>
    stockMovement({ id: type, date, type, quantity, cost, ingredient: "Chicken" })!;
  const entries = [move("PURCHASE", 10, 1000), supplierPayment({ id: "s1", date, amount: 1000, method: "Bank", supplier: "Poultry" })];
  assert.equal(profitAndLoss(balancesOf(entries)).netProfit, 0);
  const used = profitAndLoss(balancesOf([...entries, move("CONSUMPTION", -3, 300), move("WASTAGE", -1, 100)]));
  assert.equal(used.cogs, 300);
  assert.equal(used.operatingExpenses, 100);
  assert.equal(stockMovement({ id: "t", date, type: "TRANSFER", quantity: 5, cost: 50, ingredient: "Oil" }), null);
});

test("an expense counts when billed, not again when paid", () => {
  const entries = [
    expenseBill({ id: "e1", date, amount: 900, categoryCode: ACCOUNT.salaries, title: "Salary" }),
    expensePayment({ id: "x1", date, amount: 400, accountCode: ACCOUNT.bank, categoryCode: ACCOUNT.salaries, title: "Salary" }),
  ];
  const balances = balancesOf(entries);
  assert.equal(profitAndLoss(balances).labour, 900);
  assert.equal(balanceSheet(balances).liabilities.find((r) => r.code === ACCOUNT.salariesPayable)?.amount, 500);
});

test("cash flow separates financing and ignores transfers that net to zero", () => {
  const flow = cashFlow(100, [
    { amount: 1000, against: [ACCOUNT.capital] },
    { amount: 500, against: [ACCOUNT.receivable] },
    { amount: -200, against: [ACCOUNT.equipment] },
    { amount: 0, against: [] },
  ]);
  assert.deepEqual([flow.operating, flow.investing, flow.financing, flow.closing], [500, -200, 1000, 1400]);
});

test("unbalanced entries are refused", () => {
  assert.throws(() => lines([ACCOUNT.cash, 10], [ACCOUNT.foodSales, -9.99]));
});

test("periods follow Karachi days", () => {
  const period = resolvePeriod("today", "Asia/Karachi", {}, new Date("2026-03-10T21:00:00Z"));
  assert.equal(period.from, "2026-03-11");
  assert.equal(period.start.toISOString(), "2026-03-10T19:00:00.000Z");
  assert.equal(resolvePeriod("last_month", "Asia/Karachi", {}, date).to, "2026-02-28");
});

test("planning figures", () => {
  assert.deepEqual(breakEven({ fixedCosts: 300_000, variablePercent: 40, orderValue: 1000, operatingDays: 25, dailyOrders: 40 }),
    { monthlySales: 500_000, dailySales: 20_000, dailyOrders: 20, marginOfSafety: 50 });
  assert.equal(forecast([{ revenue: 10, expenses: 5 }], 0, 7), null);
  assert.equal(forecast(Array(14).fill({ revenue: 10, expenses: 5 }), 100, 7)?.cash, 135);
  assert.equal(budgetUse(1000, 860, 0.5).state, "HIGH");
  assert.equal(ageing(new Date(Date.now() - 45 * 86_400_000)).bucket, "31–60 days");
  assert.equal(suggestedPrice(300, 60), 750);
});

test("assistant picks up money questions in three languages", () => {
  const asked = (question: string) => { const ask = understand(question, { now: date, timeZone: "Asia/Karachi" }); return [ask?.topic, ask?.period?.key]; };
  assert.deepEqual(asked("Profit this month?"), ["profit", "this_month"]);
  assert.deepEqual(asked("aaj ka kharcha kitna hai"), ["expenses", "today"]);
  assert.deepEqual(asked("آج کا منافع"), ["profit", "today"]);
  assert.deepEqual(asked("aaj ka munafa"), ["profit", "today"]);
  assert.deepEqual(asked("expenses last month"), ["expenses", "last_month"]);
  assert.equal(asked("which tables are free")[0], "tables");
});

test("each role reaches only its own finance pages", () => {
  const pages = (role: UserRole) => Object.keys(PAGE_RULES).filter((href) => href.startsWith("/dashboard/finance") && canVisit(roleAccess(role), href));
  assert.ok(pages("OWNER").includes("/dashboard/finance/settings"));
  assert.ok(pages("ACCOUNTANT").includes("/dashboard/finance/ledger") && !pages("ACCOUNTANT").includes("/dashboard/finance/settings"));
  assert.ok(!pages("MANAGER").includes("/dashboard/finance/transactions") && pages("MANAGER").includes("/dashboard/finance/expenses"));
  assert.deepEqual(pages("CASHIER"), ["/dashboard/finance/drawer"]);
  assert.deepEqual(pages("WAITER"), []);
});
