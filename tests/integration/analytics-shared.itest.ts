import "./env";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { localDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { menuProfitability } from "@/services/finance/analysis.service";
import { financeOverview, reportsResource } from "@/services/finance/reports.service";
import { getRestaurantDashboardOverview } from "@/services/dashboard.service";
import { analyticsWorld, at, removeAnalyticsWorlds, ZONE } from "./analytics-world";

const worlds: string[] = [];
after(async () => { await removeAnalyticsWorlds(worlds); await prisma.$disconnect(); });

test("the dashboard, the finance pages and the sales report give the same sales", async () => {
  const w = await analyticsWorld("shared", { books: true });
  worlds.push(w.restaurantId);
  const today = localDay(new Date(), ZONE);
  const now = new Date();
  const dish = await w.dish("Tikka", 400);
  await w.sell({ lines: [{ dish, quantity: 5, price: 400, cost: 700 }], at: now, tax: 100, discount: 200, tip: 50 });
  await w.sell({ lines: [{ dish, quantity: 2, price: 400, cost: 280 }], at: now, type: "DELIVERY", delivery: 150 });
  const back = await w.sell({ lines: [{ dish, quantity: 1, price: 400, cost: 140 }], at: now });
  await w.refund(back.payments[0].id, new Date());
  // Ordered now but not served, so it is not a sale yet.
  await w.sell({ lines: [{ dish, quantity: 9, price: 400 }], at: now, status: "PREPARING", unpaid: true });
  // Ordered yesterday and served today.
  await w.sell({ lines: [{ dish, quantity: 1, price: 400, cost: 140 }], at: now, createdAt: at(today, -3) });

  const z = (await getRestaurantDashboardOverview(w.restaurantId)).analytics.zReport;
  assert.deepEqual([z.ordersToday, z.grossSales, z.discountsToday, z.refundsToday, z.netSales, z.tipsToday], [4, 3750, 200, 400, 3150, 50]);

  const query = new URLSearchParams({ period: "today" });
  const finance = await financeOverview(w.owner, query);
  assert.ok(finance.activated);
  assert.equal(finance.pnl.netSales, 3150);
  assert.equal(finance.charts.orderTypes.reduce((s, c) => s + c.value, 0), 3150);

  const table = (await reportsResource.read(w.owner, new URLSearchParams({ period: "today", report: "daily_sales" }))) as { rows: unknown[][] };
  assert.deepEqual(table.rows, [[today, 4, 3750, 200, 400, 3150, 100]]);

  const [tikka] = await menuProfitability(w.restaurantId, at(today, 0), at(today, 24));
  assert.equal(tikka.quantity, 9);
});
