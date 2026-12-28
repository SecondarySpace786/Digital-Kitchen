import { connection, NextResponse } from "next/server";
import { can } from "@/lib/access";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { orderScope, tableScope } from "@/lib/scope";
import { requireTenantApiSession } from "@/lib/tenant";

export interface LiveNotificationItem {
  id: string;
  kind: "NEW_ORDER" | "ORDER_READY" | "SERVICE_REQUEST" | "PAYMENT" | "FINANCE";
  title: string;
  message: string;
  href: string;
  severity: "urgent" | "warning" | "success";
  createdAt: string;
}

/** Empty until the finance tables exist, so the bell keeps working before the migration. */
async function pendingExpenses(restaurantId: string) {
  try {
    return await prisma.expense.findMany({
      where: { restaurantId, status: "PENDING_APPROVAL" },
      select: { id: true, title: true, submittedBy: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
  } catch {
    return [];
  }
}

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession();
    if (!session.restaurantId) {
      return NextResponse.json({ notifications: [] });
    }

    const thirtyMinsAgo = new Date(Date.now() - 30 * 60_000);

    const approvals = can(session, "finance.approve") ? await pendingExpenses(session.restaurantId) : [];

    const [orders, requests, payments] = await Promise.all([
      prisma.order.findMany({
        where: {
          restaurantId: session.restaurantId,
          status: {
            in: [
              ...(can(session, "orders.approve") ? (["PENDING_APPROVAL"] as const) : []),
              ...(can(session, "orders.serve") ? (["READY"] as const) : []),
            ],
          },
          ...orderScope(session),
        },
        include: {
          table: { select: { number: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 15,
      }),
      prisma.serviceRequest.findMany({
        where: {
          restaurantId: session.restaurantId,
          status: "OPEN",
          table: tableScope(session),
          ...(can(session, "orders.serve", "payments.process") ? {} : { id: { in: [] } }),
        },
        include: {
          table: { select: { number: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
      prisma.payment.findMany({
        where: {
          restaurantId: session.restaurantId,
          status: "SUCCEEDED",
          createdAt: { gte: thirtyMinsAgo },
          ...(can(session, "payments.process") ? {} : { id: { in: [] } }),
        },
        include: {
          order: {
            select: {
              orderNumber: true,
              table: { select: { number: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    const notifications: LiveNotificationItem[] = [
      ...orders.map((order) => {
        const isPending = order.status === "PENDING_APPROVAL";
        return {
          id: `order:${order.id}:${order.status}`,
          kind: isPending ? ("NEW_ORDER" as const) : ("ORDER_READY" as const),
          title: isPending
            ? `New Order · ${order.table ? `Table ${order.table.number}` : "Delivery"}`
            : `Order Ready · ${order.table ? `Table ${order.table.number}` : "Delivery"}`,
          message: isPending
            ? `${order.orderNumber} needs staff approval`
            : `${order.orderNumber} is ready to serve`,
          href: "/dashboard/orders",
          severity: isPending ? ("urgent" as const) : ("success" as const),
          createdAt: order.updatedAt.toISOString(),
        };
      }),
      ...approvals.map((expense) => ({
        id: `expense:${expense.id}`,
        kind: "FINANCE" as const,
        title: "Expense needs approval",
        message: `${expense.title}${expense.submittedBy ? ` · ${expense.submittedBy}` : ""}`,
        href: "/dashboard/finance/expenses",
        severity: "warning" as const,
        createdAt: expense.createdAt.toISOString(),
      })),
      ...requests.map((req) => ({
        id: `req:${req.id}`,
        kind: "SERVICE_REQUEST" as const,
        title: `${req.type.replaceAll("_", " ")} · Table ${req.table.number}`,
        message: req.message?.trim() || "Customer requested assistance",
        href: "/dashboard/floor-map",
        severity: "urgent" as const,
        createdAt: req.createdAt.toISOString(),
      })),
      ...payments.map((pay) => ({
        id: `pay:${pay.id}`,
        kind: "PAYMENT" as const,
        title: `Payment Received · ${
          pay.order.table ? `Table ${pay.order.table.number}` : "Delivery"
        }`,
        message: `${pay.order.orderNumber} paid via ${pay.method.replaceAll("_", " ")}`,
        href: "/dashboard/payments",
        severity: "success" as const,
        createdAt: pay.createdAt.toISOString(),
      })),
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return NextResponse.json({ notifications });
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
    const msg = error instanceof Error ? error.message : "";
    if (
      code === "P1001" ||
      code === "P1002" ||
      code === "P1017" ||
      msg.includes("Can't reach database server") ||
      msg.includes("ConnectionReset")
    ) {
      return NextResponse.json({ notifications: [], degraded: true });
    }
    return handleApiError(error);
  }
}
