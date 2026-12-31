import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import {
  calculateSalesAndProfit,
  comparePeriods,
  round2,
} from "@/lib/analytics/metrics";
import { classifyMenuEngineering } from "@/lib/analytics/menu-engineering";
import { buildSalesForecast, type DailySalesPoint } from "@/lib/analytics/forecasting";
import {
  calculateBusinessHealth,
  detectOperationalAnomalies,
  evaluateTarget,
  type BusinessTarget,
} from "@/lib/analytics/health";

export interface AnalyticsSavedReport {
  id: string;
  name: string;
  reportType: string;
  metric: string;
  dimension: string;
  createdAt: string;
}

export interface AnalyticsHubConfig {
  defaultDays: number;
  targets: BusinessTarget[];
  savedReports: AnalyticsSavedReport[];
  anomalyThresholds: {
    maxRefundRate: number;
    maxDiscountRate: number;
    maxCancellationRate: number;
    minSalesChange: number;
  };
}

const DEFAULT_CONFIG: AnalyticsHubConfig = {
  defaultDays: 30,
  targets: [],
  savedReports: [],
  anomalyThresholds: {
    maxRefundRate: 5,
    maxDiscountRate: 20,
    maxCancellationRate: 10,
    minSalesChange: -20,
  },
};

function readConfig(alertThresholds: unknown): AnalyticsHubConfig {
  const root =
    alertThresholds && typeof alertThresholds === "object" && !Array.isArray(alertThresholds)
      ? (alertThresholds as Record<string, unknown>)
      : {};
  const raw =
    root.analyticsHub && typeof root.analyticsHub === "object" && !Array.isArray(root.analyticsHub)
      ? (root.analyticsHub as Partial<AnalyticsHubConfig>)
      : {};
  return {
    defaultDays: raw.defaultDays ?? DEFAULT_CONFIG.defaultDays,
    targets: Array.isArray(raw.targets) ? raw.targets : [],
    savedReports: Array.isArray(raw.savedReports) ? raw.savedReports : [],
    anomalyThresholds: {
      ...DEFAULT_CONFIG.anomalyThresholds,
      ...(raw.anomalyThresholds ?? {}),
    },
  };
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const session = await requireApiPermission("reports.view");
    const rawDays = Number(request.nextUrl.searchParams.get("days") ?? 30);
    const days = Number.isFinite(rawDays) && rawDays > 0 ? Math.min(365, Math.round(rawDays)) : 30;
    const now = new Date();
    const start = new Date(now.getTime() - days * 86_400_000);
    const prevStart = new Date(start.getTime() - days * 86_400_000);

    const [
      restaurant,
      orders,
      prevOrders,
      orderItems,
      expenses,
      reviews,
      customersTotal,
      customersReturning,
      openComplaints,
      deliveriesCount,
    ] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { name: true, currency: true, alertThresholds: true },
      }),
      prisma.order.findMany({
        where: { restaurantId: session.restaurantId, createdAt: { gte: start } },
        select: {
          id: true,
          orderType: true,
          status: true,
          subtotal: true,
          discountAmount: true,
          totalAmount: true,
          createdAt: true,
        },
      }),
      prisma.order.findMany({
        where: {
          restaurantId: session.restaurantId,
          createdAt: { gte: prevStart, lt: start },
          status: { not: "CANCELLED" },
        },
        select: { subtotal: true, discountAmount: true },
      }),
      prisma.orderItem.findMany({
        where: {
          order: {
            restaurantId: session.restaurantId,
            createdAt: { gte: start },
            status: { not: "CANCELLED" },
          },
          menuItemId: { not: null },
        },
        select: {
          menuItemId: true,
          nameSnapshot: true,
          quantity: true,
          unitPrice: true,
          menuItem: {
            select: {
              category: { select: { name: true } },
            },
          },
        },
      }),
      prisma.expense.aggregate({
        where: { restaurantId: session.restaurantId, date: { gte: start } },
        _sum: { amount: true },
      }),
      prisma.review.aggregate({
        where: { restaurantId: session.restaurantId, createdAt: { gte: start } },
        _avg: { rating: true },
        _count: { id: true },
      }),
      prisma.customer.count({ where: { restaurantId: session.restaurantId } }),
      prisma.customer.count({ where: { restaurantId: session.restaurantId, totalVisits: { gte: 2 } } }),
      prisma.serviceRequest.count({
        where: {
          restaurantId: session.restaurantId,
          type: "OTHER",
          status: { in: ["OPEN", "ACKNOWLEDGED"] },
          message: { startsWith: "[COMPLAINT" },
        },
      }),
      prisma.delivery.count({
        where: { restaurantId: session.restaurantId, createdAt: { gte: start } },
      }),
    ]);

    const config = readConfig(restaurant?.alertThresholds);
    const completedOrders = orders.filter((o) => o.status !== "CANCELLED");
    const cancelledOrders = orders.filter((o) => o.status === "CANCELLED");

    const grossSales = completedOrders.reduce((s, o) => s + Number(o.subtotal ?? 0), 0);
    const discounts = completedOrders.reduce((s, o) => s + Number(o.discountAmount ?? 0), 0);
    const prevNetSales = prevOrders.reduce(
      (s, o) => s + Math.max(0, Number(o.subtotal ?? 0) - Number(o.discountAmount ?? 0)),
      0
    );

    const operatingExpenses = Number(expenses._sum.amount ?? 0);
    const salesMetrics = calculateSalesAndProfit({
      grossSales,
      discounts,
      refunds: 0,
      orderCount: completedOrders.length,
      operatingExpenses,
    });

    const netSalesComparison = comparePeriods(salesMetrics.netSales, prevNetSales);
    const orderComparison = comparePeriods(completedOrders.length, prevOrders.length);

    // Channel breakdown
    const channelMap = new Map<string, { channel: string; orders: number; sales: number }>();
    for (const o of completedOrders) {
      const ch = o.orderType;
      const entry = channelMap.get(ch) ?? { channel: ch, orders: 0, sales: 0 };
      entry.orders += 1;
      entry.sales = round2(entry.sales + Number(o.subtotal ?? 0) - Number(o.discountAmount ?? 0));
      channelMap.set(ch, entry);
    }

    // Daily trend + forecasting input
    const dailyMap = new Map<string, DailySalesPoint>();
    for (const o of completedOrders) {
      const key = o.createdAt.toISOString().slice(0, 10);
      const pt = dailyMap.get(key) ?? { date: key, orders: 0, revenue: 0 };
      pt.orders += 1;
      pt.revenue = round2(pt.revenue + Number(o.subtotal ?? 0) - Number(o.discountAmount ?? 0));
      dailyMap.set(key, pt);
    }
    const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const forecast = buildSalesForecast(dailySeries, { fromDate: now });

    // Peak hours heatmap (7 weekdays x 24 hours)
    const heatmap: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const o of completedOrders) {
      heatmap[o.createdAt.getUTCDay()][o.createdAt.getUTCHours()] += 1;
    }

    // Menu engineering aggregation (no fabricated costs; null when recipe cost not loaded)
    const dishMap = new Map<string, { id: string; name: string; categoryName: string; quantitySold: number; sellingPrice: number }>();
    for (const item of orderItems) {
      if (!item.menuItemId) continue;
      const existing = dishMap.get(item.menuItemId) ?? {
        id: item.menuItemId,
        name: item.nameSnapshot,
        categoryName: item.menuItem?.category?.name ?? "Menu",
        quantitySold: 0,
        sellingPrice: Number(item.unitPrice ?? 0),
      };
      existing.quantitySold += item.quantity;
      dishMap.set(item.menuItemId, existing);
    }
    const menuEngineering = classifyMenuEngineering(
      Array.from(dishMap.values()).map((d) => ({ ...d, unitCost: null }))
    );

    const cancellationRate =
      orders.length > 0 ? round2((cancelledOrders.length / orders.length) * 100) : 0;
    const discountRate =
      salesMetrics.grossSales > 0 ? round2((salesMetrics.discounts / salesMetrics.grossSales) * 100) : 0;
    const avgRating = Number(reviews._avg.rating ?? 0);
    const repeatRate =
      customersTotal > 0 ? round2((customersReturning / customersTotal) * 100) : 0;

    // Business health score (reweights missing dimensions automatically)
    const health = calculateBusinessHealth([
      {
        key: "sales",
        label: "Sales Growth",
        weight: 25,
        score:
          netSalesComparison.percentChange === null
            ? completedOrders.length > 0
              ? 70
              : null
            : Math.min(100, Math.max(20, 70 + netSalesComparison.percentChange)),
        detail:
          netSalesComparison.percentChange === null
            ? "First period with sales data"
            : `${netSalesComparison.percentChange}% vs previous period`,
      },
      {
        key: "satisfaction",
        label: "Customer Satisfaction",
        weight: 20,
        score: reviews._count.id > 0 ? round2((avgRating / 5) * 100) : null,
        detail: reviews._count.id > 0 ? `${avgRating.toFixed(1)}/5 from ${reviews._count.id} reviews` : "No reviews yet",
      },
      {
        key: "retention",
        label: "Customer Retention",
        weight: 20,
        score: customersTotal > 0 ? Math.min(100, round2(repeatRate * 1.4)) : null,
        detail: `${repeatRate}% returning customers`,
      },
      {
        key: "operations",
        label: "Order Fulfillment",
        weight: 20,
        score: orders.length > 0 ? round2(Math.max(0, 100 - cancellationRate * 4)) : null,
        detail: `${cancellationRate}% cancellation rate`,
      },
      {
        key: "delivery",
        label: "Delivery Activity",
        weight: 15,
        score: deliveriesCount > 0 ? 78 : null,
        detail: deliveriesCount > 0 ? `${deliveriesCount} deliveries in period` : "No deliveries in period",
      },
    ]);

    const anomalies = detectOperationalAnomalies({
      refundRatePercent: 0,
      discountRatePercent: discountRate,
      cancellationRatePercent: cancellationRate,
      salesChangePercent: netSalesComparison.percentChange,
      pendingComplaints: openComplaints,
      thresholds: config.anomalyThresholds,
    });

    const targets = config.targets.map((t) => {
      const actual =
        t.metric === "NET_SALES"
          ? salesMetrics.netSales
          : t.metric === "ORDER_COUNT"
            ? salesMetrics.orderCount
            : t.metric === "AOV"
              ? salesMetrics.averageOrderValue
              : salesMetrics.foodCostPercent ?? 0;
      return { ...t, evaluation: evaluateTarget(t, actual, 10) };
    });

    return NextResponse.json({
      generatedAt: now.toISOString(),
      restaurantName: restaurant?.name ?? "Restaurant",
      currency: restaurant?.currency ?? "PKR",
      days,
      kpis: salesMetrics,
      comparisons: {
        netSales: netSalesComparison,
        orders: orderComparison,
      },
      extra: {
        cancellationRate,
        discountRate,
        avgRating: round2(avgRating),
        reviewsCount: reviews._count.id,
        repeatRate,
        customersTotal,
        customersReturning,
        openComplaints,
        deliveriesCount,
      },
      channels: Array.from(channelMap.values()),
      dailySeries,
      heatmap,
      menuEngineering,
      forecast,
      health,
      anomalies,
      targets,
      savedReports: config.savedReports,
      config,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const patchSchema = z.object({
  defaultDays: z.number().int().min(1).max(365).optional(),
  targets: z.array(z.any()).optional(),
  savedReports: z.array(z.any()).optional(),
  anomalyThresholds: z
    .object({
      maxRefundRate: z.number().min(0).max(100).optional(),
      maxDiscountRate: z.number().min(0).max(100).optional(),
      maxCancellationRate: z.number().min(0).max(100).optional(),
      minSalesChange: z.number().min(-100).max(0).optional(),
    })
    .optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = patchSchema.parse(await request.json());

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: { alertThresholds: true },
    });
    const root =
      restaurant?.alertThresholds && typeof restaurant.alertThresholds === "object" && !Array.isArray(restaurant.alertThresholds)
        ? { ...(restaurant.alertThresholds as Record<string, unknown>) }
        : {};
    const current = readConfig(root);

    const next: AnalyticsHubConfig = {
      defaultDays: body.defaultDays ?? current.defaultDays,
      targets: (body.targets as BusinessTarget[] | undefined) ?? current.targets,
      savedReports: (body.savedReports as AnalyticsSavedReport[] | undefined) ?? current.savedReports,
      anomalyThresholds: {
        ...current.anomalyThresholds,
        ...(body.anomalyThresholds ?? {}),
      },
    };

    root.analyticsHub = next;

    await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: { alertThresholds: root as object },
    });

    return NextResponse.json({ saved: true, config: next });
  } catch (error) {
    return handleApiError(error);
  }
}
