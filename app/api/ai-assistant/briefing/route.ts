import { connection, NextRequest, NextResponse } from "next/server";
import { can } from "@/lib/access";
import { formatDailyBriefing } from "@/lib/ai/assistant-core";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import { formatCurrency } from "@/lib/utils";

/**
 * Real-data Daily Business Briefing endpoint (morning | afternoon | eod).
 * Uses deterministic PostgreSQL aggregates — zero paid AI API calls.
 */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession();
    if (!can(session, "ai.use") || !can(session, "reports.view")) {
      throw new ForbiddenError();
    }
    if (!session.restaurantId) {
      return NextResponse.json({
        reply: "Connect PostgreSQL to generate a live business briefing.",
        metrics: [],
        details: [],
      });
    }

    const modeParam = request.nextUrl.searchParams.get("mode");
    const mode: "morning" | "afternoon" | "eod" =
      modeParam === "morning" || modeParam === "afternoon" || modeParam === "eod"
        ? modeParam
        : new Date().getHours() < 12
          ? "morning"
          : new Date().getHours() < 18
            ? "afternoon"
            : "eod";

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);

    const [
      restaurant,
      todayPay,
      yesterdayPay,
      todayOrders,
      pendingOrders,
      todayExpenses,
      openComplaints,
      upcomingBookings,
      activeDeliveries,
    ] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { name: true, currency: true },
      }),
      prisma.payment.aggregate({
        where: {
          restaurantId: session.restaurantId,
          status: "SUCCEEDED",
          createdAt: { gte: startOfToday },
        },
        _sum: { totalPaid: true },
      }),
      prisma.payment.aggregate({
        where: {
          restaurantId: session.restaurantId,
          status: "SUCCEEDED",
          createdAt: { gte: startOfYesterday, lt: startOfToday },
        },
        _sum: { totalPaid: true },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: { not: "CANCELLED" },
          createdAt: { gte: startOfToday },
        },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: "PENDING_APPROVAL",
        },
      }),
      prisma.expense.aggregate({
        where: {
          restaurantId: session.restaurantId,
          date: { gte: startOfToday },
        },
        _sum: { amount: true },
      }),
      prisma.serviceRequest.count({
        where: {
          restaurantId: session.restaurantId,
          type: "OTHER",
          status: { in: ["OPEN", "ACKNOWLEDGED"] },
          message: { startsWith: "[COMPLAINT" },
        },
      }),
      prisma.tableBooking.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["WAITING", "CONFIRMED", "READY"] },
        },
      }),
      prisma.delivery.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["PENDING", "PREPARING", "READY_FOR_PICKUP", "ASSIGNED", "PICKED_UP", "ON_THE_WAY"] },
        },
      }),
    ]);

    const currency = restaurant?.currency ?? "PKR";
    const todaySales = Number(todayPay._sum.totalPaid ?? 0);
    const yesterdaySales = Number(yesterdayPay._sum.totalPaid ?? 0);
    const expensesVal = Number(todayExpenses._sum.amount ?? 0);

    const briefing = formatDailyBriefing({
      restaurantName: restaurant?.name ?? "Your Restaurant",
      currency,
      mode,
      todaySales,
      yesterdaySales,
      todayOrders,
      pendingOrders,
      todayExpenses: expensesVal,
      openComplaints,
      upcomingBookings,
      activeDeliveries,
      lowStockCount: 0,
    });

    return NextResponse.json({
      title: briefing.title,
      reply: `${briefing.summary}\n\n• ${briefing.recommendations.join("\n• ")}`,
      generatedAt: new Date().toISOString(),
      metrics: [
        { label: "Today's Revenue", value: formatCurrency(todaySales, currency) },
        { label: "Today's Orders", value: String(todayOrders) },
        { label: "Pending Approval", value: String(pendingOrders) },
        { label: "Expenses Today", value: formatCurrency(expensesVal, currency) },
      ],
      details: briefing.recommendations.map((rec, idx) => ({
        title: `Action ${idx + 1}`,
        badge: mode.toUpperCase(),
        subtitle: rec,
      })),
      action: { label: "Open Business Intelligence", href: "/dashboard/analytics" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
