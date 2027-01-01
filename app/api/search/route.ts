import { connection, NextRequest, NextResponse } from "next/server";
import { canVisit } from "@/lib/access";
import { handleApiError } from "@/lib/errors";
import { LOCAL_ORDER_NUMBER_RE } from "@/lib/order-number";
import { orderStatusLabel, placeLabel } from "@/lib/order-place";
import { prisma } from "@/lib/prisma";
import { orderScope, tableScope } from "@/lib/scope";
import { requireTenantApiSession } from "@/lib/tenant";

export interface GlobalSearchResultItem {
  id: string;
  category: "TABLE" | "ORDER" | "DELIVERY" | "CUSTOMER";
  title: string;
  subtitle: string;
  badge: string;
  href: string;
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession();
    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

    if (!q) {
      return NextResponse.json({ results: [] });
    }

    // Each result group needs the permission to open the page it links to.
    const only = (href: string) => (canVisit(session, href) ? {} : { id: { in: [] } });

    const [tables, orders, deliveries, customers] = await Promise.all([
      prisma.table.findMany({
        where: {
          restaurantId: session.restaurantId,
          isActive: true,
          AND: [only("/dashboard/tables"), tableScope(session)],
          OR: [
            { number: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
            { zone: { contains: q, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          number: true,
          name: true,
          zone: true,
          status: true,
          capacity: true,
        },
        take: 5,
      }),
      prisma.order.findMany({
        where: {
          restaurantId: session.restaurantId,
          orderType: { not: "DELIVERY" },
          AND: [only("/dashboard/orders"), orderScope(session)],
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" } },
            { guestName: { contains: q, mode: "insensitive" } },
            ...(LOCAL_ORDER_NUMBER_RE.test(q.toUpperCase()) ? [{ notes: { contains: q.toUpperCase() } }] : []),
            { table: { number: { contains: q, mode: "insensitive" } } },
          ],
        },
        select: {
          id: true,
          orderNumber: true,
          guestName: true,
          status: true,
          orderType: true,
          table: { select: { number: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.delivery.findMany({
        where: {
          restaurantId: session.restaurantId,
          AND: [only("/dashboard/delivery")],
          OR: [
            { deliveryCode: { contains: q, mode: "insensitive" } },
            { customerName: { contains: q, mode: "insensitive" } },
            { customerPhone: { contains: q, mode: "insensitive" } },
            { order: { orderNumber: { contains: q, mode: "insensitive" } } },
          ],
        },
        select: {
          id: true,
          deliveryCode: true,
          customerName: true,
          customerPhone: true,
          status: true,
          order: { select: { orderNumber: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.customer.findMany({
        where: {
          restaurantId: session.restaurantId,
          AND: [only("/dashboard/customers")],
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          totalVisits: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
    ]);

    const results: GlobalSearchResultItem[] = [
      ...tables.map((t) => ({
        id: `tbl-${t.id}`,
        category: "TABLE" as const,
        title: `Table ${t.number}${t.name ? ` — ${t.name}` : ""}`,
        subtitle: `${t.zone} · ${t.capacity} seats`,
        badge: t.status.replaceAll("_", " "),
        href: "/dashboard/tables",
      })),
      ...orders.map((o) => ({
        id: `ord-${o.id}`,
        category: "ORDER" as const,
        title: o.orderNumber,
        subtitle: `${placeLabel(o.orderType, o.table?.number)}${
          o.guestName ? ` · ${o.guestName}` : ""
        }`,
        badge: orderStatusLabel(o.status, o.orderType),
        href: `/dashboard/orders?q=${encodeURIComponent(o.orderNumber)}`,
      })),
      ...deliveries.map((d) => ({
        id: `dlv-${d.id}`,
        category: "DELIVERY" as const,
        title: `${d.deliveryCode} (${d.order.orderNumber})`,
        subtitle: `${d.customerName} · ${d.customerPhone}`,
        badge: d.status.replaceAll("_", " "),
        href: "/dashboard/delivery",
      })),
      ...customers.map((c) => ({
        id: `cus-${c.id}`,
        category: "CUSTOMER" as const,
        title: c.name || c.email || c.phone || "Guest Customer",
        subtitle: [c.phone, c.email].filter(Boolean).join(" · ") || "Customer record",
        badge: `${c.totalVisits} visits`,
        href: "/dashboard/customers",
      })),
    ];

    return NextResponse.json({ results });
  } catch (error) {
    return handleApiError(error);
  }
}
