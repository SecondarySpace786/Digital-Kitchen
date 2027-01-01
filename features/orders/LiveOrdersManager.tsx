"use client";

import { loadJson } from "@/lib/realtime/load";
import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useState } from "react";
import { useLiveData } from "@/components/realtime/hooks";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { TOPICS } from "@/lib/realtime/topics";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChefHat,
  Clock,
  LayoutGrid,
  List,
  Printer,
  Receipt,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge, type BadgeProps } from "@/components/ui/Badge";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { AttentionBadge } from "@/features/complaints/Attention";
import { OrderStatusBadge } from "@/features/orders/OrderStatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import {
  printThermalCustomerBill,
  printThermalKot,
  type ThermalRestaurantMeta,
} from "@/lib/thermal-print";
import { cn, formatCurrency } from "@/lib/utils";
import { LOCAL_ORDER_NUMBER_RE, normalizeOrderSearchQuery } from "@/lib/order-number";
import { orderPlace, orderStatusLabel, servedAction } from "@/lib/order-place";

export interface LiveOrderRow {
  heldUntil?: string | null;
  id: string;
  orderNumber: string;
  status: string;
  priority: string;
  guestName: string | null;
  guestEmail: string | null;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  tipAmount: number;
  totalAmount: number;
  notes: string | null;
  createdAt: string;
  orderType: string;
  /** How far the rider is, for a delivery. */
  deliveryStatus?: string | null;
  table: {
    id: string;
    number: string;
    name: string | null;
    zone: string;
  } | null;
  items: Array<{
    id: string;
    nameSnapshot: string;
    unitPrice: number;
    quantity: number;
    notes: string | null;
    status: string;
    kitchenStation: {
      id: string;
      name: string;
      code: string;
      color: string;
    } | null;
  }>;
  paidTotal: number;
}

const STATUS_VARIANT: Record<string, BadgeProps["variant"]> = {
  PENDING_APPROVAL: "warning", APPROVED: "info", PREPARING: "warning", READY: "success", SERVED: "neutral", COMPLETED: "success", CANCELLED: "danger",
};

const badgeOf = (order: LiveOrderRow) => ({
  label: orderStatusLabel(order.status, order.orderType, order.deliveryStatus),
  variant: STATUS_VARIANT[order.status] ?? "neutral",
});

/** An exact number, or the reference on a ticket that was printed without a connection. */
function matchesSearch(order: LiveOrderRow, search: string) {
  const wanted = normalizeOrderSearchQuery(search);
  return LOCAL_ORDER_NUMBER_RE.test(wanted) ? Boolean(order.notes?.includes(wanted)) : order.orderNumber.toUpperCase() === wanted;
}

type OrderFilter = "ACTIVE" | "PENDING_APPROVAL" | "READY" | "ALL";

function toOrderFilter(status: string | null): OrderFilter | null {
  return status === "PENDING_APPROVAL" || status === "READY" ? status : null;
}

export function LiveOrdersManager({
  initialOrders,
  currency,
  restaurantInfo,
}: {
  initialOrders: LiveOrderRow[];
  currency: string;
  restaurantInfo?: ThermalRestaurantMeta;
}) {
  const { toast } = useToast();
  const [orders, setOrders] = useState<LiveOrderRow[]>(initialOrders);
  const params = useSearchParams();
  const linkedFilter = toOrderFilter(params.get("status"));
  const [linkedOrder, setLinkedOrder] = useState(params.get("q"));
  const [filter, setFilter] = useState<OrderFilter>(linkedFilter ?? "ACTIVE");
  const [seenLinkedFilter, setSeenLinkedFilter] = useState(linkedFilter);
  const [page, setPage] = useState(1);
  if (linkedFilter !== seenLinkedFilter) {
    setSeenLinkedFilter(linkedFilter);
    if (linkedFilter) {
      setFilter(linkedFilter);
      setPage(1);
    }
  }
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const refreshOrders = useLiveData(TOPICS.orders, async () => {
    setOrders((await loadJson<{ orders?: LiveOrderRow[] }>("/api/orders")).orders ?? []);
  });

  const changeStatus = async (orderId: string, status: string) => {
    if (updatingId) return;
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        const detailedError =
          err?.error?.message ||
          (err?.error?.details ? JSON.stringify(err.error.details) : null) ||
          "Could not update order.";
        toast({
          variant: "error",
          title: "Update failed",
          description: detailedError,
        });
        return;
      }
      await refreshOrders();
      toast({
        variant: "success",
        title:
          status === "APPROVED"
            ? "Order approved & sent to Kitchen"
            : `Order marked ${status.replaceAll("_", " ")}`,
      });
    } catch {
      toast({
        variant: "error",
        title: "Connection error",
        description: "Failed to communicate with order service.",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const visibleOrders = orders.filter((o) => {
    if (linkedOrder) return matchesSearch(o, linkedOrder);
    if (filter === "PENDING_APPROVAL" || filter === "READY") return o.status === filter;
    if (filter === "ACTIVE") {
      return !["COMPLETED", "CANCELLED"].includes(o.status);
    }
    return true;
  });

  const [viewMode, setViewMode] = useState<"card" | "list">("card");
  const [cardCols, setCardCols] = useState<2 | 3 | 4>(2);
  const ORDERS_PER_PAGE = 6;
  const pendingCount = orders.filter(
    (o) => o.status === "PENDING_APPROVAL"
  ).length;
  const totalPages = Math.max(1, Math.ceil(visibleOrders.length / ORDERS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = visibleOrders.slice(
    (safePage - 1) * ORDERS_PER_PAGE,
    safePage * ORDERS_PER_PAGE
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900">
            Live Orders &amp; One-Tap Approval
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Approve incoming QR table orders with one tap and track kitchen
            preparation in real time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {pendingCount > 0 && (
            <Badge variant="warning" className="motion-pop">
              <AnimatedCounter value={`${pendingCount} Waiting Approval`} />
            </Badge>
          )}
          <RefreshButton onRefresh={refreshOrders} />
        </div>
      </div>
      {linkedOrder && (
        <p className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Showing only order {linkedOrder}.{!visibleOrders.length && " It is older than the orders listed here."}
          <button type="button" onClick={() => setLinkedOrder(null)} className="font-semibold underline cursor-pointer">Show all orders</button>
        </p>
      )}

      {/* Filter Tabs & View Controls */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div
          className={cn(
            "grid gap-2 sm:flex sm:flex-wrap",
            filter === "READY" ? "grid-cols-2" : "grid-cols-3"
          )}
        >
          {(
            [
              { key: "ACTIVE", label: "Active Orders" },
              {
                key: "PENDING_APPROVAL",
                label: `Needs Approval (${pendingCount})`,
              },
              ...(filter === "READY"
                ? [{ key: "READY", label: "Ready to Serve" } as const]
                : []),
              { key: "ALL", label: "All History" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setFilter(tab.key);
                setPage(1);
                window.history.replaceState(null, "", "/dashboard/orders");
              }}
              className={cn(
                "inline-flex h-9 items-center justify-center rounded-xl border px-2 sm:px-4 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer",
                filter === tab.key
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          {viewMode === "card" && (
            <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white p-0.5 text-[11px] font-semibold">
              <span className="px-2 text-zinc-400">Cols</span>
              {([2, 3, 4] as const).map((cols) => (
                <button
                  key={cols}
                  type="button"
                  onClick={() => setCardCols(cols)}
                  className={cn(
                    "h-7 w-7 rounded-lg transition-colors cursor-pointer",
                    cardCols === cols
                      ? "bg-amber-600 text-white"
                      : "text-zinc-600 hover:bg-zinc-100"
                  )}
                >
                  {cols}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("card")}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold cursor-pointer",
                viewMode === "card"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold cursor-pointer",
                viewMode === "list"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              )}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center shadow-xs">
          <UtensilsCrossed className="mx-auto h-8 w-8 text-zinc-300" />
          <p className="mt-3 text-sm font-semibold text-zinc-800">
            No orders in this view
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Orders placed from table QR menus will appear here automatically.
          </p>
        </div>
      ) : viewMode === "list" ? (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Order</th>
                <th className="px-4 py-2.5">Table / Guest</th>
                <th className="px-4 py-2.5">Items</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <AnimatedList as="tbody" resetKey={`${filter}:${safePage}`} className="motion-stagger divide-y divide-zinc-100">
              {paginatedOrders.map((order) => {
                const badge = badgeOf(order);
                return (
                  <tr key={order.id} data-state={order.status} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-2.5 font-mono font-bold text-zinc-900 whitespace-nowrap">
                      {order.orderNumber}
                      <p className="font-sans text-[10px] font-normal text-zinc-400">
                        <TimeAgo date={order.createdAt} />
                      </p>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {(() => {
                        const loc = orderPlace({ orderType: order.orderType, tableNumber: order.table?.number });
                        return (
                          <span className={cn("inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-semibold", loc.badgeClass)}>
                            {loc.label}
                          </span>
                        );
                      })()}
                      {order.guestName && (
                        <p className="mt-0.5 text-[11px] text-zinc-500">{order.guestName}</p>
                      )}
                    </td>
                    <td className="px-4 py-2.5 max-w-xs truncate text-zinc-600">
                      {order.items
                        .map((i) => `${i.quantity}× ${i.nameSnapshot}`)
                        .join(", ")}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <AttentionBadge orderId={order.id} />
                      <OrderStatusBadge key={order.status} status={order.status} {...badge} />
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-zinc-900 whitespace-nowrap">
                      {formatCurrency(order.totalAmount, currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() =>
                            printThermalKot(
                              order,
                              restaurantInfo?.name ?? "TableOS Kitchen"
                            )
                          }
                        >
                          KOT
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() =>
                            printThermalCustomerBill(
                              order,
                              restaurantInfo ?? { name: "TableOS Restaurant", currency }
                            )
                          }
                        >
                          Bill
                        </Button>
                        {order.status === "PENDING_APPROVAL" && (
                          <Button
                            size="sm"
                            className="h-7 px-2 text-[11px]"
                            isLoading={updatingId === order.id}
                            disabled={updatingId !== null}
                            onClick={() => void changeStatus(order.id, "APPROVED")}
                          >
                            Approve
                          </Button>
                        )}
                        {order.status === "APPROVED" && (
                          <Button
                            size="sm"
                            className="h-7 px-2 text-[11px]"
                            isLoading={updatingId === order.id}
                            disabled={updatingId !== null}
                            onClick={() => void changeStatus(order.id, "PREPARING")}
                          >
                            Prepare
                          </Button>
                        )}
                        {order.status === "PREPARING" && (
                          <Button
                            size="sm"
                            className="h-7 px-2 text-[11px]"
                            isLoading={updatingId === order.id}
                            disabled={updatingId !== null}
                            onClick={() => void changeStatus(order.id, "READY")}
                          >
                            Ready
                          </Button>
                        )}
                        {order.status === "READY" && servedAction(order.orderType) && (
                          <Button
                            size="sm"
                            className="h-7 px-2 text-[11px]"
                            isLoading={updatingId === order.id}
                            disabled={updatingId !== null}
                            onClick={() => void changeStatus(order.id, "SERVED")}
                          >
                            {servedAction(order.orderType)}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </AnimatedList>
          </table>
        </div>
      ) : (
        <AnimatedList
          resetKey={`${filter}:${safePage}:${cardCols}`}
          className={cn(
            "motion-stagger grid grid-cols-1 gap-4",
            cardCols === 2
              ? "lg:grid-cols-2"
              : cardCols === 3
              ? "md:grid-cols-2 xl:grid-cols-3"
              : "md:grid-cols-2 xl:grid-cols-4"
          )}
        >
          {paginatedOrders.map((order) => {
            const badge = badgeOf(order);
            return (
              <div
                key={order.id}
                data-state={order.status}
                className={cn(
                  "rounded-2xl border bg-white p-5 shadow-xs transition-colors duration-500",
                  order.status === "PENDING_APPROVAL"
                    ? "border-amber-300 ring-1 ring-amber-200"
                    : "border-zinc-200"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-zinc-900">
                        {order.orderNumber}
                      </span>
                      {(() => {
                        const loc = orderPlace({ orderType: order.orderType, tableNumber: order.table?.number });
                        return (
                          <span className={cn("inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-semibold", loc.badgeClass)}>
                            {loc.label}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
                      <Clock className="h-3.5 w-3.5" />
                      <TimeAgo date={order.createdAt} />
                      {order.guestName ? ` · ${order.guestName}` : ""}
                    </p>
                  </div>
                  <OrderStatusBadge key={order.status} status={order.status} {...badge} />
                </div>
                <AttentionBadge orderId={order.id} className="mt-2" />

                <div className="mt-3 divide-y divide-zinc-100 border-t border-zinc-100">
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-zinc-800">
                          {item.quantity}× {item.nameSnapshot}
                        </span>
                        {item.kitchenStation && (
                          <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600">
                            {item.kitchenStation.code}
                          </span>
                        )}
                        {item.notes && (
                          <p className="text-[11px] text-amber-700">
                            Note: {item.notes}
                          </p>
                        )}
                      </div>
                      <span className="font-medium text-zinc-700">
                        {formatCurrency(item.unitPrice * item.quantity, currency)}
                      </span>
                    </div>
                  ))}
                </div>

                {order.notes && (
                  <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Order Note: {order.notes}
                  </p>
                )}

                <div className="mt-3 flex flex-col gap-3 border-t border-zinc-100 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-500">Order Total</span>
                    <span className="text-sm font-bold text-zinc-900">
                      {formatCurrency(order.totalAmount, currency)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 justify-center text-xs"
                      onClick={() =>
                        printThermalKot(
                          order,
                          restaurantInfo?.name ?? "TableOS Kitchen"
                        )
                      }
                      title="Print 80mm Kitchen Order Ticket"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print KOT
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 justify-center text-xs"
                      onClick={() =>
                        printThermalCustomerBill(
                          order,
                          restaurantInfo ?? { name: "TableOS Restaurant", currency }
                        )
                      }
                      title="Print 80mm Customer Bill"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Print Bill
                    </Button>
                    {order.status === "PENDING_APPROVAL" && (
                      <>
                        <Button
                          size="sm"
                          className="h-9 justify-center text-xs"
                          isLoading={updatingId === order.id}
                          disabled={updatingId !== null}
                          onClick={() => void changeStatus(order.id, "APPROVED")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          1-Tap Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-9 justify-center text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
                          isLoading={updatingId === order.id}
                          disabled={updatingId !== null}
                          onClick={() =>
                            void changeStatus(order.id, "CANCELLED")
                          }
                        >
                          <XCircle className="h-3.5 w-3.5 text-rose-600" />
                          Reject
                        </Button>
                      </>
                    )}
                    {order.status === "APPROVED" && (
                      <Button
                        size="sm"
                        isLoading={updatingId === order.id}
                        disabled={updatingId !== null}
                        onClick={() => void changeStatus(order.id, "PREPARING")}
                      >
                        <ChefHat className="h-3.5 w-3.5" />
                        Start Preparing
                      </Button>
                    )}
                    {order.status === "PREPARING" && (
                      <Button
                        size="sm"
                        isLoading={updatingId === order.id}
                        disabled={updatingId !== null}
                        onClick={() => void changeStatus(order.id, "READY")}
                      >
                        Mark Ready
                      </Button>
                    )}
                    {order.status === "READY" && servedAction(order.orderType) && (
                      <Button
                        size="sm"
                        isLoading={updatingId === order.id}
                        disabled={updatingId !== null}
                        onClick={() => void changeStatus(order.id, "SERVED")}
                      >
                        {servedAction(order.orderType)}
                      </Button>
                    )}
                    {order.status === "SERVED" && order.orderType !== "DELIVERY" && (
                      <Button
                        size="sm"
                        variant="outline"
                        isLoading={updatingId === order.id}
                        disabled={updatingId !== null}
                        onClick={() => void changeStatus(order.id, "COMPLETED")}
                      >
                        Complete Order
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </AnimatedList>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-xs shadow-xs">
          <span className="text-zinc-500">
            Page <strong>{safePage}</strong> of <strong>{totalPages}</strong> (
            {visibleOrders.length} orders)
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
