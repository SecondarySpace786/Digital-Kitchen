import type { OrgPermission } from "./roles";

export interface OrgTab { label: string; any: OrgPermission[]; /** Always speaks about now, or about the dates of its own records. */ noPeriod?: boolean }

/** The pages of head office that show figures. Each tab is one sheet, on screen and as a file. */
export const ORG_PAGES = {
  overview: {
    label: "Organization Overview", description: "All branches together, from the records of each one",
    tabs: {
      summary: { label: "Overview", any: ["org.view", "org.revenue"] },
      profit: { label: "Profit and loss", any: ["org.profit"] },
      balance: { label: "Balance sheet", any: ["org.profit"], noPeriod: true },
      cash: { label: "Cash flow", any: ["org.profit"] },
      budgets: { label: "Budgets", any: ["org.profit"], noPeriod: true },
      payroll: { label: "Payroll", any: ["org.payroll"] },
    },
  },
  comparison: {
    label: "Branch Comparison", description: "Branches side by side, each judged by its own numbers",
    tabs: {
      ranking: { label: "Ranking", any: ["org.revenue"] },
      trends: { label: "Trends", any: ["org.revenue"] },
      dishes: { label: "Dishes", any: ["org.revenue"] },
      costs: { label: "Costs", any: ["org.profit"] },
      complaints: { label: "Complaints", any: ["org.customers"] },
      loyalty: { label: "Loyalty", any: ["org.customers"] },
      campaigns: { label: "Campaigns", any: ["org.campaigns"] },
      targets: { label: "Targets", any: ["org.revenue"], noPeriod: true },
    },
  },
} as const satisfies Record<string, { label: string; description: string; tabs: Record<string, OrgTab> }>;

export type OrgPageKey = keyof typeof ORG_PAGES;
export const orgTabs = (page: OrgPageKey) => Object.entries(ORG_PAGES[page].tabs) as [string, OrgTab][];
