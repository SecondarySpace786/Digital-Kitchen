import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import { formatCurrency } from "@/lib/utils";

const askSchema = z.object({
  question: z.string().trim().min(1).max(400),
});

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession();
    const body = await request.json();
    const { question } = askSchema.parse(body);

    if (!session.restaurantId) {
      return NextResponse.json({
        reply:
          "Database workspace is currently disconnected. Connect PostgreSQL to view live sales, team, tables, and order insights.",
        metrics: [],
        details: [],
        action: { label: "Open Settings", href: "/dashboard/settings" },
      });
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sevenDaysAgo = new Date(startOfDay);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      restaurant,
      todayPaymentsAgg,
      todayOrdersCount,
      pendingOrders,
      preparingOrders,
      readyOrders,
      openRequests,
      tablesList,
      staffList,
      kitchenStations,
      menuCount,
      comboCount,
      customersCount,
      repeatCustomersCount,
      activeBookingsCount,
      waitlistCount,
      topOrderItems,
    ] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { name: true, currency: true, slug: true },
      }),
      prisma.payment.aggregate({
        where: {
          restaurantId: session.restaurantId,
          status: "SUCCEEDED",
          createdAt: { gte: startOfDay },
        },
        _sum: { totalPaid: true, tipAmount: true },
        _count: { id: true },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: { not: "CANCELLED" },
          createdAt: { gte: startOfDay },
        },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: "PENDING_APPROVAL",
        },
      }),
      prisma.order.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["APPROVED", "PREPARING"] },
        },
      }),
      prisma.order.count({
        where: { restaurantId: session.restaurantId, status: "READY" },
      }),
      prisma.serviceRequest.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["OPEN", "ACKNOWLEDGED"] },
        },
      }),
      prisma.table.findMany({
        where: { restaurantId: session.restaurantId, isActive: true },
        orderBy: { number: "asc" },
        select: {
          number: true,
          zone: true,
          capacity: true,
          status: true,
          qrCodeToken: true,
        },
      }),
      prisma.user.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: [{ role: "asc" }, { name: "asc" }],
        select: {
          name: true,
          role: true,
          isActive: true,
          assignedStation: { select: { name: true } },
        },
      }),
      prisma.kitchenStation.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: { sortOrder: "asc" },
        select: { name: true, code: true, isActive: true },
      }),
      prisma.menuItem.count({
        where: { restaurantId: session.restaurantId, isAvailable: true },
      }),
      prisma.comboDeal.count({
        where: { restaurantId: session.restaurantId, isActive: true },
      }),
      prisma.customer.count({
        where: { restaurantId: session.restaurantId },
      }),
      prisma.customer.count({
        where: { restaurantId: session.restaurantId, totalVisits: { gte: 2 } },
      }),
      prisma.tableBooking.count({
        where: {
          restaurantId: session.restaurantId,
          status: { in: ["WAITING", "CONFIRMED", "READY"] },
        },
      }),
      prisma.tableBooking.count({
        where: {
          restaurantId: session.restaurantId,
          type: "WAITLIST",
          status: { in: ["WAITING", "READY"] },
        },
      }),
      prisma.orderItem.groupBy({
        by: ["nameSnapshot"],
        where: {
          order: {
            restaurantId: session.restaurantId,
            status: { not: "CANCELLED" },
            createdAt: { gte: sevenDaysAgo },
          },
        },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: "desc" } },
        take: 4,
      }),
    ]);

    const currency = restaurant?.currency ?? "USD";
    const todayRevenue = Number(todayPaymentsAgg._sum.totalPaid ?? 0);
    const todayTips = Number(todayPaymentsAgg._sum.tipAmount ?? 0);
    const totalTables = tablesList.length;
    const occupiedTables = tablesList.filter(
      (t) => t.status === "OCCUPIED"
    ).length;
    const qrActiveTables = tablesList.filter((t) =>
      Boolean(t.qrCodeToken)
    ).length;
    const q = question.toLowerCase();

    // 1. Team & Staff Roles
    if (
      /\b(team|staff|member|members|role|roles|kaun|kon|employee|worker|waiter|chef|manager|cashier)\b/.test(
        q
      )
    ) {
      const activeStaff = staffList.filter((s) => s.isActive).length;
      return NextResponse.json({
        reply: `Your team has ${staffList.length} member(s) (${activeStaff} active). Here are their roles and assignments:`,
        metrics: [
          { label: "Total Team", value: String(staffList.length) },
          { label: "Active Accounts", value: String(activeStaff) },
        ],
        details: staffList.map((s) => ({
          title: s.name,
          badge: s.role,
          subtitle: s.assignedStation
            ? `Station: ${s.assignedStation.name}`
            : s.isActive
            ? "Active"
            : "Inactive",
        })),
        action: { label: "Manage Team & Roles", href: "/dashboard/staff" },
      });
    }

    // 2. Tables & QR Codes
    if (
      /\b(qr|table|tables|seat|seating|khali|occupied|available|zone|laga)\b/.test(
        q
      )
    ) {
      const availableCount = tablesList.filter(
        (t) => t.status === "AVAILABLE"
      ).length;
      return NextResponse.json({
        reply: `You have ${totalTables} active tables, and ${qrActiveTables} have active QR codes assigned. Currently ${occupiedTables} occupied and ${availableCount} available:`,
        metrics: [
          { label: "Tables with QR", value: `${qrActiveTables}/${totalTables}` },
          { label: "Available Now", value: String(availableCount) },
          { label: "Occupied Now", value: String(occupiedTables) },
        ],
        details: tablesList.slice(0, 12).map((t) => ({
          title: `Table ${t.number} (${t.zone})`,
          badge: t.qrCodeToken ? "QR Active" : "No QR",
          subtitle: `${t.capacity} seats · ${t.status}`,
        })),
        action: { label: "Open Tables & QR", href: "/dashboard/tables" },
      });
    }

    // 3. Kitchen Stations & KDS
    if (/\b(station|stations|kds|grill|bar)\b/.test(q)) {
      return NextResponse.json({
        reply: `There are ${kitchenStations.length} kitchen station(s) configured, with ${preparingOrders} order(s) currently preparing:`,
        metrics: [
          { label: "Stations", value: String(kitchenStations.length) },
          { label: "In Kitchen", value: String(preparingOrders) },
          { label: "Ready", value: String(readyOrders) },
        ],
        details: kitchenStations.map((st) => ({
          title: st.name,
          badge: st.code,
          subtitle: st.isActive ? "Active Station" : "Inactive",
        })),
        action: { label: "Open Kitchen Display", href: "/dashboard/kitchen" },
      });
    }

    // 4. Sales / Revenue / Z-Report
    if (
      /\b(sale|sales|revenue|kamai|earning|income|z-report|payment|paisa|today)\b/.test(
        q
      )
    ) {
      return NextResponse.json({
        reply: `Today's collected revenue for ${restaurant?.name ?? "your restaurant"} is ${formatCurrency(todayRevenue, currency)} across ${todayOrdersCount} order(s).`,
        metrics: [
          {
            label: "Today's Revenue",
            value: formatCurrency(todayRevenue, currency),
          },
          { label: "Orders Today", value: String(todayOrdersCount) },
          { label: "Tips Collected", value: formatCurrency(todayTips, currency) },
          {
            label: "Payments Count",
            value: String(todayPaymentsAgg._count.id),
          },
        ],
        action: { label: "Open Payments", href: "/dashboard/payments" },
      });
    }

    // 5. Orders / Pending Approval
    if (/\b(order|orders|pending|cook|ready|approve)\b/.test(q)) {
      return NextResponse.json({
        reply: `Currently ${pendingOrders} order(s) are awaiting approval, ${preparingOrders} are in the kitchen, and ${readyOrders} are ready to serve.`,
        metrics: [
          { label: "Pending Approval", value: String(pendingOrders) },
          { label: "In Kitchen", value: String(preparingOrders) },
          { label: "Ready to Serve", value: String(readyOrders) },
          { label: "Orders Today", value: String(todayOrdersCount) },
        ],
        action: { label: "Open Live Orders", href: "/dashboard/orders" },
      });
    }

    // 6. Alerts / Floor Map
    if (/\b(alert|alerts|call|floor|service)\b/.test(q)) {
      return NextResponse.json({
        reply: `${occupiedTables}/${totalTables} tables are currently occupied with ${openRequests} active customer assistance alert(s).`,
        metrics: [
          { label: "Occupied Tables", value: `${occupiedTables}/${totalTables}` },
          { label: "Open Alerts", value: String(openRequests) },
          { label: "Ready Orders", value: String(readyOrders) },
        ],
        action: { label: "Open Floor Map", href: "/dashboard/floor-map" },
      });
    }

    // 7. Top Dishes / Menu
    if (/\b(dish|dishes|top|best|popular|selling|menu|combo|combos|bik)\b/.test(q)) {
      return NextResponse.json({
        reply: `Your menu has ${menuCount} available dish(es) and ${comboCount} active combo(s). Top sellers over the last 7 days:`,
        metrics: [
          { label: "Available Dishes", value: String(menuCount) },
          { label: "Active Combos", value: String(comboCount) },
        ],
        details: topOrderItems.map((t) => ({
          title: t.nameSnapshot,
          badge: `${t._sum.quantity ?? 0} sold`,
          subtitle: "Top seller (7 days)",
        })),
        action: { label: "Open Menu Manager", href: "/dashboard/menu" },
      });
    }

    // 8. Customers / Repeat Visits
    if (/\b(customer|customers|guest|repeat|visit|visits|loyalty|points)\b/.test(q)) {
      return NextResponse.json({
        reply: `You have ${customersCount} registered customer(s), including ${repeatCustomersCount} repeat visitor(s) with 2+ visits.`,
        metrics: [
          { label: "Total Customers", value: String(customersCount) },
          { label: "Repeat Visitors", value: String(repeatCustomersCount) },
        ],
        action: { label: "Open Customers", href: "/dashboard/customers" },
      });
    }

    // 9. Bookings & Waitlist
    if (/\b(book|booking|bookings|waitlist|reserve|reservation|queue)\b/.test(q)) {
      return NextResponse.json({
        reply: `There are ${activeBookingsCount} active booking/waitlist entries, with ${waitlistCount} party/parties currently in the live waitlist.`,
        metrics: [
          { label: "Active Bookings", value: String(activeBookingsCount) },
          { label: "Live Waitlist", value: String(waitlistCount) },
        ],
        action: { label: "Open Bookings", href: "/dashboard/bookings" },
      });
    }

    // Default Overview
    return NextResponse.json({
      reply: `Live workspace overview for ${restaurant?.name ?? "your restaurant"}:`,
      metrics: [
        {
          label: "Today's Revenue",
          value: formatCurrency(todayRevenue, currency),
        },
        { label: "Pending Orders", value: String(pendingOrders) },
        { label: "Tables & QR", value: `${qrActiveTables}/${totalTables}` },
        { label: "Team Members", value: String(staffList.length) },
      ],
      details: [],
      action: { label: "View Overview", href: "/dashboard" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
