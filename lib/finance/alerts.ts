export interface AlertInput {
  netProfit: number;
  netSales: number;
  previousNetSales: number;
  netMargin: number | null;
  wastage: number;
  overduePayables: number;
  overdueReceivables: number;
  pendingExpenses: number;
  billsDueSoon: number;
  cashShortages: number;
  budgetsOver: number;
  missingCosts: number;
  lossMakingDishes: number;
  balanced: boolean;
}

export interface FinanceAlert {
  id: string;
  title: string;
  href: string;
}

const base = "/dashboard/finance";

/** Only conditions that are true right now produce an alert. */
export function financeAlerts(input: AlertInput): FinanceAlert[] {
  const rules: [boolean, string, string, string][] = [
    [!input.balanced, "discrepancy", "The books do not balance", `${base}/ledger`],
    [input.netProfit < 0, "loss", "This period is making a loss", `${base}/profit-loss`],
    [input.previousNetSales > 0 && input.netSales < input.previousNetSales * 0.8, "sales", "Sales are down more than 20%", `${base}/profit-loss`],
    [input.netSales > 0 && input.netProfit >= 0 && (input.netMargin ?? 0) < 10, "margin", "Net margin is below 10%", `${base}/profit-loss`],
    [input.netSales > 0 && input.wastage > input.netSales * 0.03, "wastage", "Wastage is above 3% of sales", "/dashboard/inventory/wastage"],
    [input.overduePayables > 0, "payables", `${input.overduePayables} supplier balance(s) overdue`, `${base}/payable`],
    [input.overdueReceivables > 0, "receivables", `${input.overdueReceivables} unpaid bill(s) overdue`, `${base}/receivable`],
    [input.pendingExpenses > 0, "approvals", `${input.pendingExpenses} expense(s) waiting for approval`, `${base}/expenses`],
    [input.billsDueSoon > 0, "bills", `${input.billsDueSoon} bill(s) due within 7 days`, `${base}/expenses`],
    [input.cashShortages > 0, "shortage", `${input.cashShortages} cash shortage(s) not yet reviewed`, `${base}/drawer`],
    [input.budgetsOver > 0, "budget", `${input.budgetsOver} budget(s) exceeded`, `${base}/budgets`],
    [input.lossMakingDishes > 0, "dishes", `${input.lossMakingDishes} dish(es) sell below cost`, `${base}/menu-profit`],
    [input.missingCosts > 0, "costs", `${input.missingCosts} stock movement(s) have no cost, so profit is overstated`, "/dashboard/inventory/movements"],
  ];
  return rules.filter(([active]) => active).map(([, id, title, href]) => ({ id, title, href }));
}
