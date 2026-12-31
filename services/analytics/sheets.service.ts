import "server-only";
import { can } from "@/lib/access";
import { ANALYTICS, tabOf, type PageKey } from "@/lib/analytics/pages";
import type { Sheet } from "@/lib/analytics/sheet";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { PeriodKey } from "@/lib/finance/period";
import { heading, scopeOf, sees, type Actor, type Scope, type Sees } from "./context";
import * as customers from "./sheets/customers";
import * as menu from "./sheets/menu";
import * as operations from "./sheets/operations";
import * as overview from "./sheets/overview";
import * as profit from "./sheets/profit";
import * as sales from "./sheets/sales";

type Build = (scope: Scope, query: URLSearchParams, sees: Sees) => Promise<Sheet>;

/** One builder per tab. The screen, every download and every scheduled report use the same one, so they cannot disagree. */
const BUILDERS: Record<string, Build> = {
  "overview.dashboard": (s, _, see) => overview.dashboard(s, see), "overview.health": (s) => overview.healthSheet(s), "overview.insights": (s, _, see) => overview.insightSheet(s, see), "overview.targets": (s) => overview.targetSheet(s), "overview.forecast": overview.forecastSheet,
  "sales.overview": sales.salesOverview, "sales.orders": sales.orderAnalytics, "sales.payments": sales.paymentAnalysis, "sales.peak": sales.peakHours, "sales.zreport": sales.zReport, "sales.compare": sales.comparisons,
  "profit.overview": profit.profitOverview, "profit.income": (s, _, see) => profit.incomeAndExpenses(s, see), "profit.costs": (s, _, see) => profit.costAnalysis(s, see), "profit.cashflow": profit.cashFlowSheet, "profit.breakeven": (s, _, see) => profit.breakEvenSheet(s, see), "profit.simulator": profit.simulatorSheet,
  "menu.dishes": (s, _, see) => menu.dishPerformance(s, see), "menu.engineering": menu.menuEngineering, "menu.categories": (s, _, see) => menu.categoryPerformance(s, see), "menu.combos": menu.comboAnalysis, "menu.recipes": menu.recipeProfitability, "menu.simulator": profit.simulatorSheet,
  "operations.inventory": (s, _, see) => operations.inventorySheet(s, see), "operations.suppliers": operations.supplierSheet, "operations.kitchen": operations.kitchenSheet, "operations.staff": (s, _, see) => operations.staffSheet(s, see), "operations.delivery": (s, _, see) => operations.deliverySheet(s, see), "operations.tables": operations.tableSheet,
  "customers.customers": (s, _, see) => customers.customerSheet(s, see), "customers.retention": customers.retentionSheet, "customers.loyalty": customers.loyaltySheet, "customers.campaigns": (s, _, see) => customers.campaignSheet(s, see), "customers.complaints": customers.complaintSheet,
};

const USUAL: Partial<Record<string, PeriodKey>> = { "sales.zreport": "today" };

export function assertTab(actor: Actor, page: string, tab: string) {
  const spec = tabOf(page, tab);
  if (!spec || !BUILDERS[`${page}.${tab}`]) throw new NotFoundError("This report does not exist.");
  if (!can(actor, ...spec.any)) throw new ForbiddenError();
  return spec;
}

/** The figures of one tab for this person: the permission is checked here, whoever asks. */
export async function openTab(actor: Actor, page: string, tab: string, query: URLSearchParams, now = new Date()) {
  const spec = assertTab(actor, page, tab);
  const scope = await scopeOf(actor, query, USUAL[`${page}.${tab}`] ?? "this_month", now);
  const sheet = await BUILDERS[`${page}.${tab}`](scope, query, sees(actor));
  return { ...heading(scope), page: page as PageKey, tab, title: spec.label, group: ANALYTICS[page as PageKey].label, sheet };
}
export type OpenTab = Awaited<ReturnType<typeof openTab>>;
