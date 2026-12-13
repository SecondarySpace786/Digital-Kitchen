"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Printer,
  Receipt,
  RefreshCw,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import {
  printThermalCustomerBill,
  printThermalKot,
  type ThermalRestaurantMeta,
} from "@/lib/thermal-print";
import { cn, formatCurrency, formatRelativeTime } from "@/lib/utils";

export interface LiveOrderRow {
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
  table: {
    id: string;
    number: string;
    name: string | null;
    zone: string;
  };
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

const STATUS_BADGE: Record<
  string,
  { label: string; variant: "warning" | "info" | "success" | "neutral" | "danger" }
> = {
  PENDING_APPROVAL: { label: "Pending Approval", variant: "warning" },
  APPROVED: { label: "Approved", variant: "info" },
  PREPARING: { label: "Preparing", variant: "warning" },
  READY: { label: "Ready", variant: "success" },
  SERVED: { label: "Served", variant: "neutral" },
  COMPLETED: { label: "Completed", variant: "success" },
  CANCELLED: { label: "Cancelled", variant: "danger" },
};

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
  const [filter, setFilter] = useState<"ACTIVE" | "PENDING_APPROVAL" | "ALL">(
    "ACTIVE"
  );
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const refreshOrders = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/orders", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setOrders(json.orders ?? []);
      }
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void refreshOrders();
    }, 2500);
    return () => clearInterval(timer);
  }, []);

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
    if (filter === "PENDING_APPROVAL") return o.status === "PENDING_APPROVAL";
    if (filter === "ACTIVE") {
      return !["COMPLETED", "CANCELLED"].includes(o.status);
    }
    return true;
  });

  const [page, setPage] = useState(1);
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
        <div className="min-w-0 flex-1">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900">
            Live Orders &amp; One-Tap Approval
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Approve incoming QR table orders with one tap and track kitchen
            preparation in real time.
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2 shrink-0">
          {pendingCount > 0 && (
            <Badge variant="warning">{pendingCount} Waiting Approval</Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            isLoading={refreshing}
            onClick={() => void refreshOrders()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
        {(
          [
            { key: "ACTIVE", label: "Active Orders" },
            {
              key: "PENDING_APPROVAL",
              label: `Needs Approval (${pendingCount})`,
            },
            { key: "ALL", label: "All History" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setFilter(tab.key);
              setPage(1);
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
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {paginatedOrders.map((order) => {
            const badge = STATUS_BADGE[order.status] ?? {
              label: order.status,
              variant: "neutral" as const,
            };
            return (
              <div
                key={order.id}
                className={cn(
                  "rounded-2xl border bg-white p-5 shadow-xs",
                  order.status === "PENDING_APPROVAL"
                    ? "border-amber-300 ring-1 ring-amber-200"
                    : "border-zinc-200"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-zinc-900">
                        {order.orderNumber}
                      </span>
                      <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-800">
                        Table {order.table.number}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
                      <Clock className="h-3.5 w-3.5" />
                      {formatRelativeTime(order.createdAt)}
                      {order.guestName ? ` · ${order.guestName}` : ""}
                    </p>
                  </div>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </div>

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
                    {order.status === "READY" && (
                      <Button
                        size="sm"
                        isLoading={updatingId === order.id}
                        disabled={updatingId !== null}
                        onClick={() => void changeStatus(order.id, "SERVED")}
                      >
                        Mark Served
                      </Button>
                    )}
                    {order.status === "SERVED" && (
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
        </div>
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
