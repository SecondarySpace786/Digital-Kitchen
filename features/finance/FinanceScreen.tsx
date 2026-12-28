"use client";

import React from "react";
import type { ScreenProps } from "@/features/inventory/screen";
import type { PermissionKey } from "@/lib/rbac";
import { BudgetsScreen, FinanceSettingsScreen, MenuProfitScreen, ReportsScreen, StatementsScreen } from "./Analysis";
import { ExpensesScreen, PayableScreen, ReceivableScreen } from "./Books";
import { AccountsScreen, DrawerScreen, TransactionsScreen } from "./Money";
import { FinanceOverviewScreen } from "./Overview";
import { Tabs } from "./shared";

const SCREENS: Record<string, React.ComponentType<ScreenProps>> = {
  "": FinanceOverviewScreen,
  expenses: ExpensesScreen,
  accounts: AccountsScreen,
  transactions: TransactionsScreen,
  drawer: DrawerScreen,
  receivable: ReceivableScreen,
  payable: PayableScreen,
  "profit-loss": StatementsScreen,
  "menu-profit": MenuProfitScreen,
  budgets: BudgetsScreen,
  reports: ReportsScreen,
  ledger: (props) => <ReportsScreen {...props} params={{ report: "ledger" }} />,
  settings: FinanceSettingsScreen,
};

const GROUPS: [section: string, label: string][][] = [
  [["accounts", "Cash & Bank"], ["transactions", "Transactions"], ["drawer", "Cash Drawer"]],
  [["receivable", "Receivable"], ["payable", "Payable"]],
  [["profit-loss", "Profit & Loss"], ["menu-profit", "Menu Profitability"], ["budgets", "Budgets"], ["reports", "Reports"], ["ledger", "Ledger"]],
];

const hrefOf = (section: string) => (section ? `/dashboard/finance/${section}` : "/dashboard/finance");

export function FinanceScreen({ section, permissions, allowed, currency, params }: {
  section: string;
  permissions: PermissionKey[];
  /** Sections this person may open. */
  allowed: string[];
  currency: string;
  params: Record<string, string>;
}) {
  const Screen = SCREENS[section];
  const can = (permission: PermissionKey) => permissions.includes(permission);
  const tabs = GROUPS.find((g) => g.some(([s]) => s === section))?.filter(([s]) => allowed.includes(s));
  return Screen ? (
    <div className="space-y-4">
      {tabs && <Tabs active={hrefOf(section)} items={tabs.map(([s, label]) => [hrefOf(s), label])} />}
      <Screen key={section} can={can} currency={currency} params={params} />
    </div>
  ) : null;
}
