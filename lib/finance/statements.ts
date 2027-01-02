import type { AccountType } from "@prisma/client";
import { ACCOUNT } from "./accounts";
import { percent, sumMoney } from "./money";

export interface Balance {
  code: string;
  name: string;
  type: AccountType;
  isCash: boolean;
  debit: number;
  credit: number;
}

export interface Row {
  code: string;
  name: string;
  amount: number;
}

const DEBIT_NATURE: AccountType[] = ["ASSET", "COGS", "EXPENSE"];

/** Positive means the account holds what its type normally holds. */
export const natural = (b: Balance) => sumMoney(DEBIT_NATURE.includes(b.type) ? [b.debit, -b.credit] : [b.credit, -b.debit]);

const rows = (balances: Balance[], test: (b: Balance) => boolean): Row[] =>
  balances.filter(test).map((b) => ({ code: b.code, name: b.name, amount: natural(b) })).filter((r) => r.amount !== 0);
const total = (list: Row[]) => sumMoney(list.map((r) => r.amount));
const amountOf = (balances: Balance[], code: string) => total(rows(balances, (b) => b.code === code));

const CONTRA: string[] = [ACCOUNT.discounts, ACCOUNT.salesReturns];
const LABOUR: string[] = [ACCOUNT.salaries, ACCOUNT.bonuses];

export function profitAndLoss(balances: Balance[]) {
  const sales = rows(balances, (b) => b.type === "INCOME" && !CONTRA.includes(b.code) && b.code !== ACCOUNT.otherIncome);
  const grossSales = total(sales);
  // Contra income accounts carry debits, so their natural balance is negative.
  const discounts = sumMoney([-amountOf(balances, ACCOUNT.discounts)]);
  const salesReturns = sumMoney([-amountOf(balances, ACCOUNT.salesReturns)]);
  const netSales = sumMoney([grossSales, -discounts, -salesReturns]);
  const costRows = rows(balances, (b) => b.type === "COGS");
  const cogs = total(costRows);
  const grossProfit = sumMoney([netSales, -cogs]);
  const expenseRows = rows(balances, (b) => b.type === "EXPENSE" && b.code !== ACCOUNT.incomeTax);
  const operatingExpenses = total(expenseRows);
  const otherIncome = amountOf(balances, ACCOUNT.otherIncome);
  const incomeTax = amountOf(balances, ACCOUNT.incomeTax);
  const operatingProfit = sumMoney([grossProfit, -operatingExpenses]);
  const netProfit = sumMoney([operatingProfit, otherIncome, -incomeTax]);
  const labour = total(expenseRows.filter((r) => LABOUR.includes(r.code)));
  return {
    sales, grossSales, discounts, salesReturns, netSales, costRows, cogs, grossProfit,
    expenseRows, operatingExpenses, operatingProfit, otherIncome, incomeTax, netProfit, labour,
    grossMargin: percent(grossProfit, netSales),
    netMargin: percent(netProfit, netSales),
    foodCostPercent: percent(cogs, netSales),
    labourPercent: percent(labour, netSales),
    primeCostPercent: percent(sumMoney([cogs, labour]), netSales),
  };
}

/** Needs balances from the beginning of the books up to the date shown. */
export function balanceSheet(balances: Balance[]) {
  const receivable = amountOf(balances, ACCOUNT.receivable);
  // Money taken before the food is served is owed to the customer, not by them.
  const assets = rows(balances, (b) => b.type === "ASSET" && !(b.code === ACCOUNT.receivable && receivable < 0));
  const liabilities = rows(balances, (b) => b.type === "LIABILITY");
  if (receivable < 0) liabilities.push({ code: ACCOUNT.deposits, name: "Customer advances", amount: -receivable });
  const equity = rows(balances, (b) => b.type === "EQUITY");
  const retained = profitAndLoss(balances).netProfit;
  if (retained) equity.push({ code: "3999", name: "Retained Earnings", amount: retained });
  const totalAssets = total(assets);
  const totalLiabilities = total(liabilities);
  const totalEquity = total(equity);
  return { assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity, balanced: totalAssets === sumMoney([totalLiabilities, totalEquity]) };
}

export function trialBalance(balances: Balance[]) {
  const list = balances
    .map((b) => {
      const net = sumMoney([b.debit, -b.credit]);
      return { code: b.code, name: b.name, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 };
    })
    .filter((r) => r.debit || r.credit);
  const debit = sumMoney(list.map((r) => r.debit));
  const credit = sumMoney(list.map((r) => r.credit));
  return { rows: list, debit, credit, balanced: debit === credit };
}

export interface CashMove {
  /** Change in cash caused by one entry. */
  amount: number;
  /** Account codes on the other side of that entry. */
  against: string[];
}

const INVESTING: string[] = [ACCOUNT.equipment, ACCOUNT.furniture];
const FINANCING: string[] = [ACCOUNT.capital, ACCOUNT.drawings, ACCOUNT.loans, ACCOUNT.openingEquity, ACCOUNT.interbranch];

export function cashFlow(opening: number, moves: CashMove[]) {
  const of = (codes: string[]) => (m: CashMove) => m.against.some((c) => codes.includes(c));
  const investing = sumMoney(moves.filter(of(INVESTING)).map((m) => m.amount));
  const financing = sumMoney(moves.filter(of(FINANCING)).map((m) => m.amount));
  const net = sumMoney(moves.map((m) => m.amount));
  return {
    opening,
    operating: sumMoney([net, -investing, -financing]),
    investing,
    financing,
    inflow: sumMoney(moves.filter((m) => m.amount > 0).map((m) => m.amount)),
    outflow: sumMoney(moves.filter((m) => m.amount < 0).map((m) => -m.amount)),
    net,
    closing: sumMoney([opening, net]),
  };
}
