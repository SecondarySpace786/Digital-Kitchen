import type { Unit } from "@/lib/analytics/sheet";
import { percent, roundMoney } from "@/lib/finance/money";

/**
 * Plain sums of one branch. Every average and percentage is worked out from these, for one branch and for all together,
 * so a branch with ten orders never weighs as much as one with a thousand.
 */
export interface Parts {
  orders: number; gross: number; discount: number; refund: number; net: number;
  cogs: number; expenses: number; labour: number; operatingProfit: number; netProfit: number;
  placed: number; cancelled: number;
  prepared: number; prepMinutes: number;
  delivered: number; deliveryMinutes: number; promised: number; onTime: number;
  reviews: number; stars: number; complaints: number;
  customers: number; returning: number;
  wastage: number; consumption: number;
  shifts: number; workedMinutes: number;
  pointsEarned: number; pointsRedeemed: number;
}

export const EMPTY_PARTS: Parts = {
  orders: 0, gross: 0, discount: 0, refund: 0, net: 0, cogs: 0, expenses: 0, labour: 0, operatingProfit: 0, netProfit: 0, placed: 0, cancelled: 0, prepared: 0, prepMinutes: 0,
  delivered: 0, deliveryMinutes: 0, promised: 0, onTime: 0, reviews: 0, stars: 0, complaints: 0, customers: 0, returning: 0, wastage: 0, consumption: 0, shifts: 0, workedMinutes: 0, pointsEarned: 0, pointsRedeemed: 0,
};
const KEYS = Object.keys(EMPTY_PARTS) as (keyof Parts)[];

export const addParts = (list: readonly Parts[]): Parts =>
  Object.fromEntries(KEYS.map((key) => [key, roundMoney(list.reduce((sum, parts) => sum + parts[key], 0))])) as unknown as Parts;

const per = (amount: number, count: number) => (count ? roundMoney(amount / count) : null);

interface Measure { label: string; unit: Unit; of: (p: Parts) => number | null; lowerIsBetter?: boolean; help: string; /** Needs the right to see profit. */ profit?: boolean; /** A share of the whole makes sense. */ adds?: boolean }

export const MEASURES = {
  net: { label: "Revenue", unit: "MONEY", of: (p) => p.net, adds: true, help: "Served orders minus discounts and refunds, without tax. Stock and money sent between branches is never part of it." },
  orders: { label: "Orders", unit: "NUMBER", of: (p) => p.orders, adds: true, help: "Orders that were served." },
  average: { label: "Average order value", unit: "MONEY", of: (p) => per(p.net, p.orders), help: "Revenue divided by orders." },
  grossProfit: { label: "Gross profit", unit: "MONEY", of: (p) => roundMoney(p.net - p.cogs), adds: true, profit: true, help: "Revenue minus the ingredients that were used." },
  netProfit: { label: "Net profit", unit: "MONEY", of: (p) => p.netProfit, adds: true, profit: true, help: "Gross profit minus running costs, plus other income, minus income tax that was entered." },
  expenses: { label: "Expenses", unit: "MONEY", of: (p) => p.expenses, adds: true, lowerIsBetter: true, profit: true, help: "Approved running costs, paid or not." },
  foodCost: { label: "Food cost", unit: "PERCENT", of: (p) => (p.cogs ? percent(p.cogs, p.net) : null), lowerIsBetter: true, profit: true, help: "Cost of ingredients as a share of revenue." },
  labour: { label: "Labour cost", unit: "PERCENT", of: (p) => (p.labour ? percent(p.labour, p.net) : null), lowerIsBetter: true, profit: true, help: "Wages and bonuses as a share of revenue." },
  wastage: { label: "Wastage", unit: "MONEY", of: (p) => p.wastage, adds: true, lowerIsBetter: true, profit: true, help: "Cost of stock written off as waste." },
  consumption: { label: "Ingredients used", unit: "MONEY", of: (p) => p.consumption, adds: true, profit: true, help: "Cost of what orders took from stock." },
  retention: { label: "Returning customers", unit: "PERCENT", of: (p) => percent(p.returning, p.customers), help: "Known customers who had ordered in the same branch before, or ordered more than once." },
  rating: { label: "Guest rating", unit: "RATING", of: (p) => per(p.stars, p.reviews), help: "All stars given, divided by the number of reviews." },
  complaintRate: { label: "Complaint rate", unit: "PERCENT", of: (p) => percent(p.complaints, p.orders), lowerIsBetter: true, help: "Complaints as a share of orders." },
  prepTime: { label: "Kitchen time", unit: "MINUTES", of: (p) => per(p.prepMinutes, p.prepared), lowerIsBetter: true, help: "From the approval of an order until it is ready." },
  deliveryTime: { label: "Delivery time", unit: "MINUTES", of: (p) => per(p.deliveryMinutes, p.delivered), lowerIsBetter: true, help: "From the order until it reaches the customer." },
  onTime: { label: "Deliveries on time", unit: "PERCENT", of: (p) => percent(p.onTime, p.promised), help: "Delivered no later than promised." },
  cancelled: { label: "Cancelled orders", unit: "PERCENT", of: (p) => percent(p.cancelled, p.placed), lowerIsBetter: true, help: "Cancelled orders as a share of all orders placed." },
  refundRate: { label: "Refund rate", unit: "PERCENT", of: (p) => percent(p.refund, roundMoney(p.gross - p.discount)), lowerIsBetter: true, help: "Refunded money as a share of sales." },
  attendance: { label: "Hours worked", unit: "HOURS", of: (p) => roundMoney(p.workedMinutes / 60), adds: true, help: "Hours between clocking in and out." },
  points: { label: "Points used", unit: "PERCENT", of: (p) => percent(p.pointsRedeemed, p.pointsEarned), help: "Loyalty points redeemed as a share of points earned." },
} as const satisfies Record<string, Measure>;

export type MeasureKey = keyof typeof MEASURES;
export const MEASURE_KEYS = Object.keys(MEASURES) as MeasureKey[];
export const measure = (key: MeasureKey): Measure => MEASURES[key];

/** Best first. Branches without a figure come last and get no place. */
export function rank<T extends { parts: Parts }>(rows: readonly T[], key: MeasureKey): (T & { value: number | null; place: number | null })[] {
  const { of, lowerIsBetter } = measure(key);
  const sorted = rows.map((row) => ({ ...row, value: of(row.parts) })).sort((a, b) =>
    a.value === null ? 1 : b.value === null ? -1 : lowerIsBetter ? a.value - b.value : b.value - a.value);
  return sorted.map((row) => ({ ...row, place: row.value === null ? null : 1 + sorted.findIndex((other) => other.value === row.value) }));
}

/** Share of the whole. Empty when losses make a share meaningless. */
export const contribution = (value: number, all: readonly number[]) => (all.some((v) => v < 0) ? null : percent(value, roundMoney(all.reduce((s, v) => s + v, 0))));
