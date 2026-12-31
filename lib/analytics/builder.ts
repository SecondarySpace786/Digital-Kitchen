import { z } from "zod";
import { percent, roundMoney } from "@/lib/finance/money";
import type { PermissionKey } from "@/lib/rbac";
import { bucketOf } from "./buckets";
import { col, sheet, type Column, type Row, type Sheet, type Unit } from "./sheet";
import { WEEKDAYS, weekdayOf } from "./sums";

/** How a figure is made from the loaded rows. Shares and averages are divided after adding up, never averaged twice. */
type Rule = { sum: string } | { part: string; whole: string; as: "share" | "average" } | { distinct: string };
export interface Metric { label: string; unit: Unit; rule: Rule; /** Only meaningful when split by these; all of the data set's dimensions when missing. */ only?: string[]; permission?: PermissionKey }
export interface DataSet { label: string; about: string; any: PermissionKey[]; dimensions: string[]; metrics: Record<string, Metric> }

export const TIME = { day: "Day", week: "Week", month: "Month", quarter: "Quarter", year: "Year", weekday: "Weekday" } as const;
export const DIMENSIONS: Record<string, string> = {
  ...TIME, hour: "Hour of day", channel: "Order type", source: "Ordered through", method: "Payment method", account: "Account", ingredient: "Ingredient", movement: "Kind of movement", guest: "New or returning", staff: "Staff member", role: "Role",
  station: "Kitchen station", dish: "Dish", zone: "Delivery zone", rider: "Rider", campaign: "Campaign", medium: "Message channel", purpose: "Purpose", kind: "Kind of points", area: "Seating area", problem: "Problem", group: "Problem group", priority: "Priority", none: "Total only",
};
const time = Object.keys(TIME);
const m = (label: string, unit: Unit, rule: Rule, more: Partial<Metric> = {}): Metric => ({ label, unit, rule, ...more });
const sum = (label: string, unit: Unit, key: string, more: Partial<Metric> = {}) => m(label, unit, { sum: key }, more);
const ratio = (label: string, unit: Unit, part: string, whole: string, more: Partial<Metric> = {}) => m(label, unit, { part, whole, as: unit === "PERCENT" ? "share" : "average" }, more);
const READ: PermissionKey[] = ["reports.view", "finance.reports"];

/** Everything a custom report may ask for. The browser sends names from this list and nothing else. */
export const DATA_SETS = {
  sales: { label: "Sales", about: "Served orders, by the time they were served", any: READ, dimensions: [...time, "hour", "channel", "source"], metrics: {
    net: sum("Net sales", "MONEY", "net"), gross: sum("Gross sales", "MONEY", "gross"), discount: sum("Discounts", "MONEY", "discount"), refund: sum("Refunds", "MONEY", "refund"), orders: sum("Completed orders", "NUMBER", "orders"), average: ratio("Average order value", "MONEY", "net", "orders"), tax: sum("Tax", "MONEY", "tax"), service: sum("Service charge", "MONEY", "service"), delivery: sum("Delivery fees", "MONEY", "delivery"),
  } },
  orders: { label: "Orders", about: "Every order, by the time it was placed", any: READ, dimensions: [...time, "hour", "channel", "source", "area"], metrics: {
    placed: sum("Orders placed", "NUMBER", "placed"), completed: sum("Completed", "NUMBER", "completed"), cancelled: sum("Cancelled", "NUMBER", "cancelled"), cancelRate: ratio("Cancellation rate", "PERCENT", "cancelled", "placed"), items: sum("Portions ordered", "NUMBER", "items"), perOrder: ratio("Portions per order", "NUMBER", "items", "placed"),
  } },
  payments: { label: "Payments", about: "Money received, with tax, by the time of payment", any: READ, dimensions: [...time, "hour", "method"], metrics: {
    taken: sum("Received", "MONEY", "taken"), tips: sum("Tips", "MONEY", "tips"), payments: sum("Payments", "NUMBER", "payments"), average: ratio("Average payment", "MONEY", "taken", "payments"),
  } },
  finance: { label: "Finance", about: "Profit and costs by the date in the books", any: ["finance.view", "finance.reports"], dimensions: [...time, "account"], metrics: {
    net: sum("Net sales", "MONEY", "net", { only: [...time, "none"] }), cogs: sum("Ingredient cost", "MONEY", "cogs"), gross: sum("Gross profit", "MONEY", "gross", { only: [...time, "none"] }), expenses: sum("Operating expenses", "MONEY", "expenses"), operating: sum("Operating profit", "MONEY", "operating", { only: [...time, "none"] }), margin: ratio("Operating margin", "PERCENT", "operating", "net", { only: [...time, "none"] }),
  } },
  inventory: { label: "Inventory", about: "Value of stock movements", any: ["inventory.costs"], dimensions: [...time, "ingredient", "movement"], metrics: {
    used: sum("Used in orders", "MONEY", "used"), waste: sum("Wastage", "MONEY", "waste"), wasteShare: ratio("Wastage against use", "PERCENT", "waste", "used", { only: [...time, "ingredient", "none"] }), bought: sum("Purchases received", "MONEY", "bought"), counted: sum("Count corrections", "MONEY", "counted"), movements: sum("Movements", "NUMBER", "movements"),
  } },
  customers: { label: "Customers", about: "Served orders of known customers", any: ["reports.view", "campaigns.manage"], dimensions: [...time, "channel", "guest"], metrics: {
    customers: m("Different customers", "NUMBER", { distinct: "customer" }), orders: sum("Orders", "NUMBER", "orders"), spend: sum("Spent", "MONEY", "spend"), average: ratio("Average order value", "MONEY", "spend", "orders"),
  } },
  workforce: { label: "Workforce", about: "Clocked shifts, by the day they began", any: ["reports.view", "staff.manage"], dimensions: [...time, "staff", "role"], metrics: {
    hours: sum("Hours worked", "HOURS", "hours"), shifts: sum("Shifts", "NUMBER", "shifts"), overtime: sum("Overtime", "HOURS", "overtime"), people: m("Different people", "NUMBER", { distinct: "person" }), average: ratio("Hours per shift", "HOURS", "hours", "shifts"),
  } },
  kitchen: { label: "Kitchen", about: "Dishes on served orders", any: ["reports.view"], dimensions: [...time, "hour", "station", "dish"], metrics: {
    portions: sum("Portions", "NUMBER", "portions"), minutes: ratio("Average cooking time", "MINUTES", "minutes", "timed"), slow: sum("Slower than planned", "NUMBER", "slow"), slowShare: ratio("Share slower than planned", "PERCENT", "slow", "timed"),
  } },
  delivery: { label: "Delivery", about: "Delivery orders, by the time they were placed", any: ["reports.view"], dimensions: [...time, "hour", "zone", "rider"], metrics: {
    total: sum("Deliveries", "NUMBER", "total"), delivered: sum("Delivered", "NUMBER", "delivered"), failed: sum("Failed", "NUMBER", "failed"), onTime: ratio("On time", "PERCENT", "onTime", "promised"), minutes: ratio("Average delivery time", "MINUTES", "minutes", "timed"), fees: sum("Delivery fees", "MONEY", "fees"), pay: sum("Rider pay", "MONEY", "pay", { permission: "delivery.manage" }),
  } },
  marketing: { label: "Marketing", about: "Campaign and automatic messages", any: ["reports.view", "campaigns.manage"], dimensions: [...time, "campaign", "medium", "purpose"], metrics: {
    messages: sum("Messages", "NUMBER", "messages"), sent: sum("Sent", "NUMBER", "sent"), failed: sum("Failed", "NUMBER", "failed"), read: sum("Read in the app", "NUMBER", "read"), people: m("Different recipients", "NUMBER", { distinct: "customer" }),
  } },
  loyalty: { label: "Loyalty", about: "Points given and used", any: ["reports.view", "campaigns.manage"], dimensions: [...time, "kind"], metrics: {
    issued: sum("Points added", "NUMBER", "issued"), used: sum("Points taken away", "NUMBER", "used"), entries: sum("Entries", "NUMBER", "entries"), members: m("Different members", "NUMBER", { distinct: "customer" }),
  } },
  complaints: { label: "Complaints", about: "Complaints, by the time they were received", any: ["complaints.view"], dimensions: [...time, "problem", "group", "dish", "priority", "area"], metrics: {
    complaints: sum("Complaints", "NUMBER", "complaints"), resolved: sum("Resolved", "NUMBER", "resolved"), resolvedShare: ratio("Share resolved", "PERCENT", "resolved", "complaints"), critical: sum("Critical", "NUMBER", "critical"), minutes: ratio("Time to first answer", "MINUTES", "minutes", "answered"),
  } },
} as const satisfies Record<string, DataSet>;
export type DataSetKey = keyof typeof DATA_SETS;
export const DATA_SET_KEYS = Object.keys(DATA_SETS) as DataSetKey[];
const setOf = (key: DataSetKey): DataSet => DATA_SETS[key];

/** Why this figure cannot be split this way, or null when it can. */
export function mismatch(dataset: DataSetKey, metric: string, dimension: string): string | null {
  const set = setOf(dataset);
  const own = Object.hasOwn(set.metrics, metric) ? set.metrics[metric] : null;
  if (!own) return "This figure does not belong to the chosen data.";
  if (dimension !== "none" && !set.dimensions.includes(dimension)) return `${set.label} cannot be split by ${(DIMENSIONS[dimension] ?? "that").toLowerCase()}.`;
  if (own.only && !own.only.includes(dimension)) return `${own.label} cannot be split by ${DIMENSIONS[dimension].toLowerCase()}, because it only makes sense for the whole restaurant.`;
  return null;
}

const day = z.iso.date();
export const definitionSchema = z.object({
  dataset: z.enum(DATA_SET_KEYS as [DataSetKey, ...DataSetKey[]]),
  metrics: z.array(z.string().max(30)).min(1, "Choose at least one figure.").max(6, "Choose at most six figures.").transform((list) => [...new Set(list)]),
  dimension: z.string().max(30),
  /** Values to keep, per dimension. An empty list keeps everything. */
  filters: z.record(z.string().max(30), z.array(z.string().max(120)).max(50)).default({}),
  period: z.object({ key: z.string().max(20), from: day.optional(), to: day.optional() }),
  chart: z.enum(["none", "columns", "lines", "bars"]).default("columns"),
}).superRefine((d, ctx) => {
  for (const name of d.metrics) { const problem = mismatch(d.dataset, name, d.dimension); if (problem) ctx.addIssue({ code: "custom", path: ["dimension"], message: problem }); }
  for (const name of Object.keys(d.filters)) if (!setOf(d.dataset).dimensions.includes(name) || name in TIME) ctx.addIssue({ code: "custom", path: ["filters"], message: `${setOf(d.dataset).label} cannot be filtered by ${(DIMENSIONS[name] ?? "that").toLowerCase()}.` });
});
export type Definition = z.infer<typeof definitionSchema>;

/** Loaded rows: the day, one value per dimension, the numbers to add up and the ids to count once. */
export interface FactRow { day: string; hour?: number; is: Record<string, string>; n: Record<string, number>; who?: Record<string, string> }

const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
export function valueOf(row: FactRow, dimension: string): string {
  if (dimension === "none") return "Total";
  if (dimension === "weekday") return WEEKDAYS[weekdayOf(row.day)];
  if (dimension === "hour") return clock(row.hour ?? 0);
  if (dimension in TIME) return bucketOf(row.day, dimension as "day");
  return row.is[dimension] || "Not set";
}

function measure(rows: readonly FactRow[], rule: Rule): number | null {
  const add = (key: string) => rows.reduce((s, r) => s + (r.n[key] ?? 0), 0);
  if ("sum" in rule) return roundMoney(add(rule.sum));
  if ("distinct" in rule) return new Set(rows.flatMap((r) => r.who?.[rule.distinct] ?? [])).size;
  const whole = add(rule.whole);
  return !whole ? null : rule.as === "share" ? percent(add(rule.part), whole) : roundMoney(add(rule.part) / whole);
}

export const matches = (row: FactRow, filters: Definition["filters"]) => Object.entries(filters).every(([name, values]) => !values.length || values.includes(valueOf(row, name)));

const MOST = 1000;

/** Turns the loaded rows into the chosen table and chart. Totals come from the rows, not from the lines, so shares and different people stay right. */
export function buildReport(definition: Definition, all: readonly FactRow[]): Sheet {
  const { metrics, dimension, chart } = definition;
  const set = setOf(definition.dataset);
  const rows = all.filter((r) => matches(r, definition.filters));
  const ordered = dimension in TIME || dimension === "hour";
  const groups = [...Map.groupBy(rows, (r) => valueOf(r, dimension))].map(([name, own]) => ({ id: name, name, ...Object.fromEntries(metrics.map((k) => [k, measure(own, set.metrics[k].rule)])) }) as Row);
  const position = (name: string) => (dimension === "weekday" ? (WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number]) + 6) % 7 : name);
  groups.sort((a, b) => (ordered ? (position(String(a.name)) < position(String(b.name)) ? -1 : 1) : Number(b[metrics[0]] ?? 0) - Number(a[metrics[0]] ?? 0) || String(a.name).localeCompare(String(b.name))));
  const columns: Column[] = [col("name", DIMENSIONS[dimension]), ...metrics.map((k) => col(k, set.metrics[k].label, set.metrics[k].unit))];
  // One chart has one scale, so only figures with the unit of the first one share it.
  const drawn = metrics.filter((k) => set.metrics[k].unit === set.metrics[metrics[0]].unit).slice(0, chart === "bars" ? 1 : 3);
  const type = chart === "none" ? null : ordered ? (chart === "bars" ? "columns" : chart) : "bars";
  return sheet({
    notices: groups.length > MOST ? [{ tone: "warning", text: `Only the first ${MOST} of ${groups.length} lines are shown. The total covers all of them.` }] : [],
    charts: type && dimension !== "none" && groups.length ? [{
      id: "chart", title: set.metrics[metrics[0]].label, type, unit: set.metrics[metrics[0]].unit, series: type === "bars" ? [{ key: "value", label: set.metrics[metrics[0]].label }] : drawn.map((k) => ({ key: k, label: set.metrics[k].label })),
      rows: (type === "bars" ? groups.slice(0, 15) : groups).map((g) => ({ at: g.id, label: String(g.name), ...(type === "bars" ? { value: g[metrics[0]] } : Object.fromEntries(drawn.map((k) => [k, g[k]]))) })),
    }] : [],
    tables: [{ id: "report", title: `${set.label} by ${DIMENSIONS[dimension].toLowerCase()}`, columns, rows: groups.slice(0, MOST), total: rows.length && dimension !== "none" ? Object.fromEntries(metrics.map((k) => [k, measure(rows, set.metrics[k].rule)])) : undefined, empty: "There are no records for this choice." }],
  });
}

/** The values each filter offers, taken from the records of the period. */
export const choicesOf = (dataset: DataSetKey, rows: readonly FactRow[]) =>
  Object.fromEntries(setOf(dataset).dimensions.filter((d) => !(d in TIME)).map((d) => [d, [...new Set(rows.map((r) => valueOf(r, d)))].sort().slice(0, 200)]));
