"use client";

import React from "react";
import type { ScreenProps } from "@/features/inventory/screen";
import type { PermissionKey } from "@/lib/rbac";
import { BudgetsScreen, FinanceSettingsScreen, MenuProfitScreen, ReportsScreen, StatementsScreen } from "./Analysis";
import { ExpensesScreen, PayableScreen, ReceivableScreen } from "./Books";
import { AccountsScreen, DrawerScreen, TransactionsScreen } from "./Money";
import { FinanceOverviewScreen } from "./Overview";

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

export function FinanceScreen({ section, permissions, currency, params }: {
  section: string;
  permissions: PermissionKey[];
  currency: string;
  params: Record<string, string>;
}) {
  const Screen = SCREENS[section];
  const can = (permission: PermissionKey) => permissions.includes(permission);
  return Screen ? <Screen key={section} can={can} currency={currency} params={params} /> : null;
}
