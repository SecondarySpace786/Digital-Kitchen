import "server-only";
import { budgetsResource, menuProfitResource, payableResource, receivableResource } from "./analysis.service";
import type { Resource } from "./context";
import { expensesResource } from "./expenses.service";
import { drawerResource, transactionsResource } from "./money.service";
import { overviewResource, reportsResource, settingsResource, statementsResource } from "./reports.service";

export const RESOURCES: Record<string, Resource> = {
  overview: overviewResource,
  transactions: transactionsResource,
  expenses: expensesResource,
  drawer: drawerResource,
  receivable: receivableResource,
  payable: payableResource,
  statements: statementsResource,
  "menu-profit": menuProfitResource,
  budgets: budgetsResource,
  reports: reportsResource,
  settings: settingsResource,
};
