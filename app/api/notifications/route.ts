import { inBackground } from "@/lib/background";
import { connection, NextResponse } from "next/server";
import { can } from "@/lib/access";
import { handleApiError } from "@/lib/errors";
import { placeLabel } from "@/lib/order-place";
import { prisma } from "@/lib/prisma";
import { kindOfType, REAL_REQUEST, REQUEST_KIND_META, type RequestKind } from "@/lib/cx/service-requests";
import { listAlerts } from "@/services/cx/alert.service";
import { runReportsSoon } from "@/services/analytics/schedules.service";
import { runLoyaltySoon } from "@/services/campaigns/scheduler.service";
import { runOrganizationSoon } from "@/services/organization/due.service";
import { runEscalationsSoon } from "@/services/cx/escalation.service";
import { cxReady } from "@/services/cx/ready";
import { orderScope, tableScope } from "@/lib/scope";
import { requireTenantApiSession } from "@/lib/tenant";

export interface LiveNotificationItem {
  id: string;
  kind: "NEW_ORDER" | "ORDER_READY" | "SERVICE_REQUEST" | "PAYMENT" | "FINANCE" | "CUSTOMER_CARE";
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

    const cxTables = await cxReady();
    // Keeps deadlines moving on plans whose scheduler only runs daily.
    if (cxTables) inBackground("ESCALATIONS", () => runEscalationsSoon(session.restaurantId));
    runLoyaltySoon(session.restaurantId);
    runReportsSoon(session.restaurantId);
    runOrganizationSoon();
    const alerts = cxTables ? await listAlerts(session) : [];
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
          ...REAL_REQUEST,
          ...(can(session, "orders.serve", "payments.process") ? {} : { id: { in: [] } }),
        },
        include: {
          table: { select: { number: true } },
          ...(cxTables ? { detail: { select: { kind: true } } } : {}),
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
              orderType: true,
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
            ? `New Order · ${placeLabel(order.orderType, order.table?.number)}`
            : `Order Ready · ${placeLabel(order.orderType, order.table?.number)}`,
          message: isPending
            ? `${order.orderNumber} needs staff approval`
            : `${order.orderNumber} is ready to serve`,
          href: "/dashboard/orders",
          severity: isPending ? ("urgent" as const) : ("success" as const),
          createdAt: order.updatedAt.toISOString(),
        };
      }),
      ...alerts.map((alert) => ({
        id: `alert:${alert.id}`,
        kind: "CUSTOMER_CARE" as const,
        title: alert.title,
        message: alert.message,
        href: alert.href,
        severity: alert.severity as LiveNotificationItem["severity"],
        createdAt: alert.createdAt.toISOString(),
      })),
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
        title: `${REQUEST_KIND_META[(req.detail?.kind as RequestKind | undefined) ?? kindOfType(req.type)].label} · Table ${req.table.number}`,
        message: req.message?.trim() || "Customer requested assistance",
        href: "/dashboard/floor-map",
        severity: "urgent" as const,
        createdAt: req.createdAt.toISOString(),
      })),
      ...payments.map((pay) => ({
        id: `pay:${pay.id}`,
        kind: "PAYMENT" as const,
        title: `Payment Received · ${
          placeLabel(pay.order.orderType, pay.order.table?.number)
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
