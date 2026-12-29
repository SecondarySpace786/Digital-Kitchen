import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  try {
    const session = await requireApiPermission("customers.view");
    const daysParam = Number(request.nextUrl.searchParams.get("days") ?? 30);
    const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(365, daysParam) : 30;
    const since = new Date(Date.now() - days * 86_400_000);

    const [
      totalCustomers,
      newCustomers,
      returningCustomers,
      orderAgg,
      reviewAgg,
      pendingComplaints,
      resolvedComplaints,
      serviceRows,
    ] = await Promise.all([
      prisma.customer.count({ where: { restaurantId: session.restaurantId } }),
      prisma.customer.count({ where: { restaurantId: session.restaurantId, createdAt: { gte: since } } }),
      prisma.customer.count({ where: { restaurantId: session.restaurantId, totalVisits: { gte: 2 } } }),
      prisma.order.aggregate({
        where: { restaurantId: session.restaurantId, createdAt: { gte: since }, status: { not: "CANCELLED" } },
        _avg: { totalAmount: true },
        _count: { id: true },
      }),
      prisma.review.aggregate({
        where: { restaurantId: session.restaurantId, createdAt: { gte: since } },
        _avg: { rating: true },
        _count: { id: true },
      }),
      prisma.serviceRequest.count({
        where: {
          restaurantId: session.restaurantId,
          type: "OTHER",
          message: { startsWith: "[COMPLAINT:" },
          status: { in: ["OPEN", "ACKNOWLEDGED"] },
        },
      }),
      prisma.serviceRequest.count({
        where: {
          restaurantId: session.restaurantId,
          type: "OTHER",
          message: { startsWith: "[COMPLAINT:" },
          status: "RESOLVED",
        },
      }),
      prisma.serviceRequest.groupBy({
        by: ["type"],
        where: { restaurantId: session.restaurantId, createdAt: { gte: since } },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
      }),
    ]);

    return NextResponse.json({
      days,
      insights: {
        totalCustomers,
        newCustomers,
        returningCustomers,
        orderCount: orderAgg._count.id,
        averageOrderValue: Number(orderAgg._avg.totalAmount ?? 0),
        averageRating: Number(reviewAgg._avg.rating ?? 0),
        reviewCount: reviewAgg._count.id,
        pendingComplaints,
        resolvedComplaints,
        topRequests: serviceRows.map((r) => ({ type: r.type, count: r._count.id })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
