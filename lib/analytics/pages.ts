import type { PermissionKey } from "@/lib/rbac";

const REPORTS: PermissionKey[] = ["reports.view", "finance.reports"];
const PROFIT: PermissionKey[] = ["finance.view", "finance.reports"];
const COSTS: PermissionKey[] = ["finance.view", "finance.reports", "inventory.costs"];
const MARKETING: PermissionKey[] = ["reports.view", "campaigns.manage"];

interface Tab { label: string; any: PermissionKey[]; /** Has no table to export. */ tool?: boolean }
interface Page { label: string; path: string; description: string; tabs: Record<string, Tab> }

const ROOT = "/dashboard/analytics";
const page = (path: string, label: string, description: string, tabs: Record<string, Tab>): Page => ({ path: `${ROOT}${path}`, label, description, tabs });
const tab = (label: string, any: PermissionKey[], tool = false): Tab => ({ label, any, tool });

/** Every analytics page and tab, with who may open it. Menus, pages, the API and exports all read this list. */
export const ANALYTICS = {
  overview: page("", "Business Overview", "How the business is doing, and what needs attention", {
    dashboard: tab("Executive Dashboard", [...REPORTS, "finance.view"]), health: tab("Business Health", REPORTS), insights: tab("Smart Insights", REPORTS), targets: tab("Targets", REPORTS, true), forecast: tab("Forecasting", REPORTS),
  }),
  sales: page("/sales", "Sales & Orders", "What was sold, when and how it was paid", {
    overview: tab("Sales Overview", REPORTS), orders: tab("Order Analytics", REPORTS), payments: tab("Payment Analysis", REPORTS), peak: tab("Peak Hours", REPORTS), zreport: tab("Daily Z-Report", REPORTS), compare: tab("Comparisons", REPORTS),
  }),
  profit: page("/profit", "Profit & Loss", "What is left after food, wages and bills", {
    overview: tab("Profit Overview", PROFIT), income: tab("Income & Expenses", PROFIT), costs: tab("Cost Analysis", PROFIT), cashflow: tab("Cash Flow", PROFIT), breakeven: tab("Break-even Calculator", PROFIT, true), simulator: tab("Profit Simulator", PROFIT, true),
  }),
  menu: page("/menu", "Menu Intelligence", "Which dishes sell and which ones earn", {
    dishes: tab("Dish Performance", REPORTS), engineering: tab("Menu Engineering", COSTS), categories: tab("Category Performance", REPORTS), combos: tab("Combo Analysis", COSTS), recipes: tab("Recipe Profitability", COSTS), simulator: tab("Price Simulator", COSTS, true),
  }),
  operations: page("/operations", "Operations", "Stock, kitchen, staff, delivery and tables", {
    inventory: tab("Inventory", ["reports.view", "inventory.reports"]), suppliers: tab("Suppliers", ["inventory.costs"]), kitchen: tab("Kitchen", ["reports.view"]), staff: tab("Staff", ["reports.view", "staff.manage"]),
    delivery: tab("Delivery", ["reports.view"]), tables: tab("Table Utilization", ["reports.view"]),
  }),
  customers: page("/customers", "Customers & Marketing", "Who comes back, and which offers worked", {
    customers: tab("Customers", MARKETING), retention: tab("Retention", MARKETING), loyalty: tab("Loyalty", MARKETING), campaigns: tab("Campaigns", MARKETING), complaints: tab("Complaints", ["complaints.view"]),
  }),
  reports: page("/reports", "Custom Reports", "Build, save, schedule and download your own reports", {
    builder: tab("Report Builder", REPORTS, true), saved: tab("Saved Reports", REPORTS, true), scheduled: tab("Scheduled Reports", REPORTS, true), history: tab("Export History", REPORTS, true),
  }),
} as const satisfies Record<string, Page>;

export type PageKey = keyof typeof ANALYTICS;
export const PAGE_KEYS = Object.keys(ANALYTICS) as PageKey[];
export const tabsFor = (key: PageKey): [string, Tab][] => Object.entries(ANALYTICS[key].tabs);
export const pagePermissions = (key: PageKey) => [...new Set(tabsFor(key).flatMap(([, t]) => t.any))];
export const tabOf = (key: string, name: string): Tab | null => (Object.hasOwn(ANALYTICS, key) ? ((ANALYTICS[key as PageKey].tabs as Record<string, Tab>)[name] ?? null) : null);
export const hrefOf = (key: PageKey, name?: string, more: Record<string, string> = {}) => {
  const query = new URLSearchParams({ ...(name && name !== tabsFor(key)[0][0] ? { tab: name } : {}), ...more }).toString();
  return `${ANALYTICS[key].path}${query ? `?${query}` : ""}`;
};
