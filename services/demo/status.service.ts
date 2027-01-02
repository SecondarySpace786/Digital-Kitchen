import "server-only";
import { prisma } from "@/lib/prisma";
import { organizationOf } from "./workspace.service";

export async function demoStatus(restaurantId: string) {
  const where = { restaurantId };
  const [restaurant, workspace, range, ...totals] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true, slug: true } }),
    prisma.demoWorkspace.findUniqueOrThrow({ where }),
    prisma.order.aggregate({ where, _min: { createdAt: true }, _max: { createdAt: true } }),
    prisma.table.count({ where }),
    prisma.menuItem.count({ where }),
    prisma.comboDeal.count({ where }),
    prisma.user.count({ where }),
    prisma.customer.count({ where }),
    prisma.order.count({ where }),
    prisma.payment.count({ where }),
    prisma.tableBooking.count({ where }),
    prisma.delivery.count({ where }),
    prisma.review.count({ where }),
    prisma.ingredient.count({ where }),
    prisma.supplier.count({ where }),
    prisma.purchaseOrder.count({ where }),
  ]);
  const labels = ["Tables", "Dishes", "Combos", "Staff", "Customers", "Orders", "Payments", "Bookings", "Deliveries", "Reviews", "Ingredients", "Suppliers", "Purchases"];
  const counts = Object.fromEntries(labels.map((label, i) => [label, totals[i]]));
  const messages = await prisma.demoMessage.findMany({ where, orderBy: { createdAt: "desc" }, take: 30 });
  const organizationId = await organizationOf(restaurantId);
  return {
    branches: organizationId ? await prisma.branch.findMany({ where: { organizationId }, orderBy: [{ isMain: "desc" }, { code: "asc" }], select: { code: true, kind: true, city: true, restaurant: { select: { name: true } } } }) : [],
    name: restaurant.name,
    slug: restaurant.slug,
    counts,
    totalRecords: totals.reduce((a, b) => a + b, 0),
    from: range._min.createdAt,
    to: range._max.createdAt,
    history: workspace.history,
    simulation: {
      status: workspace.simStatus,
      intervalMs: workspace.simInterval,
      maxEvents: workspace.simMaxEvents,
      events: workspace.simEvents,
      endsAt: workspace.simEndsAt,
      log: workspace.simLog,
    },
    messages,
  };
}
