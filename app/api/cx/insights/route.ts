import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { CLOSED_COMPLAINTS } from "@/lib/cx/complaints";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import { cxReady } from "@/services/cx/ready";
import { requireApiPermission } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const session = await requireApiPermission("customers.view");
    const daysParam = Number(request.nextUrl.searchParams.get("days") ?? 30);
    const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(365, daysParam) : 30;
    const since = new Date(Date.now() - days * 86_400_000);

    const ready = await cxReady();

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
      ready ? prisma.complaint.count({ where: { restaurantId: session.restaurantId, status: { notIn: CLOSED_COMPLAINTS } } }) : 0,
      ready ? prisma.complaint.count({ where: { restaurantId: session.restaurantId, status: { in: CLOSED_COMPLAINTS } } }) : 0,
      prisma.serviceRequest.groupBy({
        by: ["type"],
        where: { restaurantId: session.restaurantId, createdAt: { gte: since }, ...REAL_REQUEST },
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
