import "server-only";
import { prisma } from "@/lib/prisma";

export interface CustomerDirectoryRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  loyaltyPoints: number;
  totalVisits: number;
  ordersCount: number;
  reviewsCount: number;
  totalSpent: number;
  lastVisitAt: string;
  createdAt: string;
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    totalAmount: number;
    status: string;
    createdAt: string;
  }>;
}

/**
 * Lists all customers for a restaurant along with visit counts, loyalty points,
 * total spend, and recent order history.
 */
export async function listRestaurantCustomers(
  restaurantId: string
): Promise<CustomerDirectoryRow[]> {
  const customers = await prisma.customer.findMany({
    where: { restaurantId },
    include: {
      orders: {
        select: {
          id: true,
          orderNumber: true,
          totalAmount: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 15,
      },
      _count: {
        select: {
          orders: true,
          reviews: true,
        },
      },
    },
    orderBy: [{ totalVisits: "desc" }, { updatedAt: "desc" }],
  });

  return customers.map((c) => {
    const validOrders = c.orders.filter((o) => o.status !== "CANCELLED");
    const totalSpent = Number(
      validOrders
        .reduce((sum, o) => sum + Number(o.totalAmount), 0)
        .toFixed(2)
    );
    const visitCount = Math.max(c.totalVisits, c._count.orders);
    const lastVisitAt =
      c.orders[0]?.createdAt.toISOString() ?? c.updatedAt.toISOString();

    return {
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      loyaltyPoints: c.loyaltyPoints,
      totalVisits: visitCount,
      ordersCount: c._count.orders,
      reviewsCount: c._count.reviews,
      totalSpent,
      lastVisitAt,
      createdAt: c.createdAt.toISOString(),
      recentOrders: c.orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        totalAmount: Number(o.totalAmount),
        status: o.status,
        createdAt: o.createdAt.toISOString(),
      })),
    };
  });
}
