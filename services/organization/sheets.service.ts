import "server-only";
import { z } from "zod";
import { fileName, fileOf, FORMATS, type Format } from "@/lib/analytics/files";
import type { Sheet } from "@/lib/analytics/sheet";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { ORG_PAGES, orgTabs, type OrgPageKey } from "@/lib/organization/pages";
import { prisma } from "@/lib/prisma";
import { coverOf, download } from "@/services/analytics/export.service";
import { logOrganization, type OrgActor, type OrgResource } from "./context";
import { askedPeriod, assertSameCurrency, chosenBranches, filtersOf, organizationWindow } from "./figures.service";
import { campaignsSheet, complaintsSheet, costsSheet, dishesSheet, loyaltySheet, rankingSheet, targetsSheet, trendsSheet } from "./sheets/comparison";
import { balancesSheet, budgetSheet, cashSheet, payrollSheet, profitSheet } from "./sheets/finance";
import { overviewSheet } from "./sheets/overview";
import type { OrgScope } from "./sheets/shared";

const BUILDERS: { [P in OrgPageKey]: Record<keyof (typeof ORG_PAGES)[P]["tabs"], (scope: OrgScope) => Promise<Sheet>> } = {
  overview: { summary: overviewSheet, profit: profitSheet, balance: balancesSheet, cash: cashSheet, budgets: budgetSheet, payroll: payrollSheet },
  comparison: { ranking: rankingSheet, trends: trendsSheet, dishes: dishesSheet, costs: costsSheet, complaints: complaintsSheet, loyalty: loyaltySheet, campaigns: campaignsSheet, targets: targetsSheet },
};

export async function openSheet(actor: OrgActor, page: string, asked: string | null, query: URLSearchParams) {
  if (!Object.hasOwn(ORG_PAGES, page)) throw new NotFoundError();
  const key = page as OrgPageKey;
  const allowed = orgTabs(key).filter(([, spec]) => actor.can(...spec.any));
  const found = asked ? allowed.find(([name]) => name === asked) : allowed[0];
  if (!found) throw new ForbiddenError();
  const [tab, spec] = found;
  assertSameCurrency(actor);
  const reachable = actor.where(...spec.any);
  const branches = chosenBranches(reachable, query);
  const period = askedPeriod(query, key === "overview" && tab === "summary" ? "today" : "this_month");
  const now = new Date();
  const window = organizationWindow(actor, period);
  const scope: OrgScope = { actor, branches, asked: period, window, query, now };
  const build = (BUILDERS[key] as Record<string, (scope: OrgScope) => Promise<Sheet>>)[tab];
  const { organization } = actor;
  return {
    page: key, tab, title: spec.label, group: ORG_PAGES[key].label, description: ORG_PAGES[key].description, noPeriod: !!spec.noPeriod,
    tabs: allowed.map(([name, t]) => ({ key: name, label: t.label })), filters: filtersOf(reachable), shown: branches.map((b) => b.name),
    restaurant: organization.name, currency: organization.currency, timezone: organization.timezone, demo: await isDemo(actor), updatedAt: now,
    period: { key: window.key, from: window.from, to: window.to, days: window.days, running: window.running }, previous: { from: window.previous.from, to: window.previous.to },
    sheet: await build(scope),
  };
}
export type OrgView = Awaited<ReturnType<typeof openSheet>>;

const isDemo = async (actor: OrgActor) => !!(await prisma.demoWorkspace.findFirst({ where: { restaurantId: { in: actor.branches.map((b) => b.id) } }, select: { restaurantId: true } }));

const input = z.object({ page: z.string().max(30), tab: z.string().max(30).nullish(), format: z.enum(Object.keys(FORMATS) as [Format, ...Format[]]).optional() });

/** One head office tab, on screen or as a file. Both come from the same figures. */
export const sheetResource: OrgResource = {
  any: ["org.view", "org.revenue", "org.profit", "org.payroll", "org.customers", "org.campaigns"],
  read: async (actor, query) => {
    const { page, tab, format } = input.parse(Object.fromEntries(query));
    const view = await openSheet(actor, page, tab ?? null, query);
    if (!format) return view;
    const cover = coverOf(view, actor.name);
    const all = view.shown.length === view.filters.branches.length;
    const about = [`Branches: ${all ? "all" : view.shown.join(", ") || "none"}`];
    await logOrganization(prisma, actor, { kind: "EXPORT", action: `Downloaded ${view.group}: ${view.title}`, details: { format, from: view.period.from, to: view.period.to, branches: all ? "all" : view.shown } });
    return download(fileName(`${view.group} ${view.title}`, cover, format), fileOf(format, cover, [{ title: `${view.group}: ${view.title}`, about, sheet: view.sheet }]));
  },
};
