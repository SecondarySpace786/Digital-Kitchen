import type { Prisma } from "@prisma/client";
import { monthOf } from "@/lib/analytics/targets";
import { addDays } from "@/lib/finance/period";
import { sumMoney } from "@/lib/finance/money";
import type { GeneratorContext } from "../context";
import { staffOf } from "./setup";

const DAY = 86_400_000;
const PKT = 5 * 3_600_000;
const localDay = (at: Date) => new Date(at.getTime() + PKT).toISOString().slice(0, 10);
const nice = (value: number) => Math.max(1000, Math.round(value / 10_000) * 10_000);

/** Goals, saved reports, a schedule and calculator examples, so no analytics page starts empty. */
export function insights(ctx: GeneratorContext) {
  const { world, restaurantId, now } = ctx;
  const owner = staffOf(ctx, "OWNER")[0];
  const by = { createdByName: owner?.name ?? "Demo Owner" };
  const mine = { ...by, createdById: owner?.id ?? null };
  const today = localDay(now);
  const thisMonth = monthOf(today);
  const lastMonth = monthOf(addDays(thisMonth.startDay, -1));
  const soldFrom = (from: Date) => sumMoney(world.order.filter((o) => o.status === "COMPLETED" && new Date(o.createdAt!) >= from).map((o) => Number(o.totalAmount) - Number(o.taxAmount ?? 0)));
  const span = Math.min(ctx.days, 60);
  const usual = (soldFrom(new Date(now.getTime() - span * DAY)) / span) * 30;

  const goal = (name: string, metric: string, value: number, days: { startDay: string; endDay: string }) =>
    world.businessTarget.push({ id: ctx.id("target"), restaurantId, name, metric, value, ...days, ...by });
  goal("Monthly sales goal", "NET_SALES", nice(usual * 1.05), thisMonth);
  goal("Food cost limit", "FOOD_COST", 35, thisMonth);
  goal("Deliveries on time", "DELIVERY_ON_TIME", 85, thisMonth);
  if (ctx.days > 45) goal("Monthly sales goal", "NET_SALES", nice(usual * 0.95), lastMonth);

  const report = (name: string, daysAgo: number, definition: Prisma.InputJsonValue) =>
    world.savedReport.push({ id: ctx.id("report"), restaurantId, name, shared: true, definition, ...mine, createdAt: new Date(now.getTime() - daysAgo * DAY) });
  report("Sales by order type", 30, { dataset: "sales", metrics: ["net", "orders"], dimension: "channel", filters: {}, period: { key: "last_month" }, chart: "bars" });
  report("Monthly sales and discounts", 21, { dataset: "sales", metrics: ["net", "discount"], dimension: "month", filters: {}, period: { key: "last_6_months" }, chart: "columns" });
  report("Complaints by problem", 12, { dataset: "complaints", metrics: ["complaints", "resolved"], dimension: "problem", filters: {}, period: { key: "last_3_months" }, chart: "bars" });

  const scenario = (kind: string, name: string, input: Prisma.InputJsonValue) =>
    world.savedScenario.push({ id: ctx.id("scenario"), restaurantId, kind, name, input, ...mine, createdAt: new Date(now.getTime() - 9 * DAY) });
  scenario("PRICE", "Raise a 1,200 dish to 1,350", { dish: "Example dish", price: 1200, newPrice: 1350, ingredientCost: 550, ingredientChange: 0, recipeChange: 0, packaging: 0, newPackaging: 0, otherCost: 0, discount: 0, quantity: 100, demandChange: -25 });
  scenario("BREAK_EVEN", "Fixed costs of 300,000", { fixedCosts: 300_000, targetProfit: 100_000, days: 30, lines: [{ name: "Average dish", price: 1000, variableCost: 600, mix: 1 }] });

  world.reportSchedule.push({
    id: ctx.id("schedule"), restaurantId, name: "Weekly business summary", frequency: "WEEKLY", hour: 8, weekday: 1, monthDay: 1,
    sections: ["overview.dashboard", "sales.overview"], channels: ["IN_APP"], recipientIds: owner ? [owner.id] : [], active: true, nextRunAt: new Date(now.getTime() + 3 * DAY), ...mine,
    createdAt: new Date(now.getTime() - 14 * DAY),
  });
}
