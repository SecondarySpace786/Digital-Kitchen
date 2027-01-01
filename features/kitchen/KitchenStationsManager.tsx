"use client";

import { TicketTimer } from "./TicketTimer";
import { loadJson } from "@/lib/realtime/load";
import React, { useEffect, useState } from "react";
import { useDueTickets } from "./useDueTickets";
import { useLiveData, useLiveRouterRefresh, useSyncedState } from "@/components/realtime/hooks";
import { useUrlParam } from "@/components/navigation/useUrlParam";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { TOPICS } from "@/lib/realtime/topics";
import type { Topic } from "@/lib/realtime/topics";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Edit3,
  Flame,
  Layers,
  Plus,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import type { ThermalRestaurantMeta } from "@/lib/thermal-print";
import { AttentionBadge } from "@/features/complaints/Attention";
import { placeLabel, servedAction } from "@/lib/order-place";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { LiveOrderRow } from "@/features/orders/LiveOrdersManager";

export interface KitchenStationRow {
  id: string;
  name: string;
  code: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  _count: {
    menuItems: number;
    staff: number;
  };
}

const COLOR_PRESETS = [
  "#f97316",
  "#ef4444",
  "#0ea5e9",
  "#10b981",
  "#8b5cf6",
  "#eab308",
];

const STATION_TOPICS: Topic[] = ["KitchenStation"];

export function KitchenStationsManager({
  initialStations,
  initialOrders = [],
  canManage,
}: {
  initialStations: KitchenStationRow[];
  initialOrders?: LiveOrderRow[];
  canManage: boolean;
  restaurantInfo?: ThermalRestaurantMeta;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useUrlParam("tab", "kds", ["kds", "stations"]);
  const [stations, setStations] = useSyncedState(initialStations);
  const [orders, setOrders] = useState<LiveOrderRow[]>(initialOrders);
  const due = useDueTickets(orders);
  const [kdsFilter, setKdsFilter] = useState<
    "ACTIVE" | "APPROVED" | "PREPARING" | "READY"
  >("ACTIVE");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<KitchenStationRow | null>(
    null
  );

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [color, setColor] = useState("#f97316");
  const [sortOrder, setSortOrder] = useState("1");
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const refreshOrders = useLiveData(TOPICS.kitchen, async () => {
    setOrders((await loadJson<{ orders?: LiveOrderRow[] }>("/api/orders")).orders ?? []);
  });
  const { refresh: refreshStations, refreshing: refreshingStations } =
    useLiveRouterRefresh(STATION_TOPICS);

  const changeOrderStatus = async (orderId: string, status: string) => {
    if (updatingOrderId) return;
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        toast({
          variant: "error",
          title: "Update failed",
          description: err?.error?.message ?? "Could not update order status.",
        });
        return;
      }
      await refreshOrders();
      toast({
        variant: "success",
        title:
          status === "PREPARING"
            ? "Cooking started"
            : status === "READY"
            ? "Order ready for pickup"
            : `Status changed to ${status}`,
      });
    } catch {
      toast({
        variant: "error",
        title: "Connection error",
        description: "Failed to update order status.",
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const kitchenTickets = due.filter((o) => {
    if (kdsFilter === "APPROVED") return o.status === "APPROVED";
    if (kdsFilter === "PREPARING") return o.status === "PREPARING";
    if (kdsFilter === "READY") return o.status === "READY";
    return ["APPROVED", "PREPARING", "READY"].includes(o.status);
  });

  const activeKitchenCount = due.filter((o) =>
    ["APPROVED", "PREPARING"].includes(o.status)
  ).length;

  function openCreateModal() {
    setEditingStation(null);
    setName("");
    setCode("");
    setColor("#f97316");
    setSortOrder(String(stations.length + 1));
    setIsActive(true);
    setModalOpen(true);
  }

  function openEditModal(station: KitchenStationRow) {
    setEditingStation(station);
    setName(station.name);
    setCode(station.code);
    setColor(station.color);
    setSortOrder(String(station.sortOrder));
    setIsActive(station.isActive);
    setModalOpen(true);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      const endpoint = editingStation
        ? `/api/kitchen-stations/${editingStation.id}`
        : "/api/kitchen-stations";
      const method = editingStation ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code: code.toUpperCase(),
          color,
          sortOrder: Number(sortOrder) || 0,
          isActive,
        }),
      });

      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Save failed",
          description: body?.error?.message ?? "Please check station fields.",
        });
        return;
      }

      const saved = body.station as KitchenStationRow;
      setStations((prev) =>
        editingStation
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [...prev, saved]
      );
      setModalOpen(false);
      toast({
        variant: "success",
        title: editingStation ? "Station updated" : "Station created",
        description: `${saved.name} (${saved.code}) is ready for dish routing.`,
      });
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to save kitchen station.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(station: KitchenStationRow) {
    setDeletingId(station.id);
    try {
      const res = await fetch(`/api/kitchen-stations/${station.id}`, {
        method: "DELETE",
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Delete failed",
          description: body?.error?.message ?? "Could not delete station.",
        });
        return;
      }

      setStations((prev) => prev.filter((s) => s.id !== station.id));
      toast({
        variant: "info",
        title: "Station deleted",
        description: `${station.name} removed.`,
      });
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to delete station.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Tab Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("kds")}
            className={cn(
              "relative flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] sm:text-xs font-bold transition-all cursor-pointer",
              activeTab === "kds"
                ? "bg-zinc-900 text-white shadow-xs"
                : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            )}
          >
            <ChefHat className="h-3.5 w-3.5 shrink-0" />
            <span>Live Kitchen Display</span>
            {activeKitchenCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-900">
                {activeKitchenCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("stations")}
            className={cn(
              "relative flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] sm:text-xs font-bold transition-all cursor-pointer",
              activeTab === "stations"
                ? "bg-zinc-900 text-white shadow-xs"
                : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            )}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>Kitchen Stations</span>
            {stations.length > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-extrabold text-zinc-950 shadow-xs">
                {stations.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === "kds" ? (
          <RefreshButton onRefresh={refreshOrders} label="Refresh Tickets" />
        ) : (
          <div className="flex items-center gap-2">
            <RefreshButton onRefresh={refreshStations} busy={refreshingStations} />
            {canManage && (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={openCreateModal}
              >
                Add Station
              </Button>
            )}
          </div>
        )}
      </div>

      {activeTab === "kds" ? (
        /* ============================================================== */
        /* LIVE KDS DISPLAY                                              */
        /* ============================================================== */
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4 shadow-xs space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Filter Orders
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: "ACTIVE", label: "All Active" },
                  { id: "APPROVED", label: "Approved / Incoming" },
                  { id: "PREPARING", label: "Cooking / Preparing" },
                  { id: "READY", label: "Ready for Server" },
                ] as const
              ).map((f) => {
                const count =
                  f.id === "ACTIVE"
                    ? activeKitchenCount
                    : due.filter((o) => o.status === f.id).length;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setKdsFilter(f.id)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                      kdsFilter === f.id
                        ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300"
                        : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                    )}
                  >
                    {f.label} ({count})
                  </button>
                );
              })}
            </div>
            {/* <div className="text-[11px] text-zinc-400">
              Auto-refreshes every 5s
            </div> */}
          </div>

          {kitchenTickets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center shadow-xs">
              <UtensilsCrossed className="mx-auto h-8 w-8 text-zinc-400" />
              <p className="mt-3 text-sm font-semibold text-zinc-900">
                No active kitchen tickets
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Incoming orders approved from the Orders tab will automatically
                appear here for kitchen preparation.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {kitchenTickets.map((order) => {
                const isApproved = order.status === "APPROVED";
                const isPreparing = order.status === "PREPARING";
                const isReady = order.status === "READY";
                const elapsedSec = Math.max(
                  0,
                  Math.floor((nowMs - new Date(order.createdAt).getTime()) / 1000)
                );
                const mins = Math.floor(elapsedSec / 60);
                const priorityLabel = (order.priority || "NORMAL").toUpperCase();

                return (
                  <div
                    key={order.id}
                    className={cn(
                      "flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-xs transition-all",
                      isApproved
                        ? "border-amber-300 ring-2 ring-amber-400/30"
                        : isPreparing
                        ? "border-orange-300 bg-orange-50/20"
                        : "border-emerald-200 bg-emerald-50/20"
                    )}
                  >
                    {/* Ticket Header */}
                    <div>
                      <div className="flex items-start justify-between gap-2 border-b border-zinc-100 pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-base font-extrabold text-zinc-900">
                              {placeLabel(order.orderType, order.table?.number)}
                            </span>
                            {order.table && (
                              <span className="text-xs text-zinc-400">
                                ({order.table.zone})
                              </span>
                            )}
                            <Badge
                              variant={
                                priorityLabel === "RUSH" ||
                                priorityLabel === "HIGH" ||
                                priorityLabel === "VIP"
                                  ? "danger"
                                  : "neutral"
                              }
                              className="text-[9px] px-1.5 py-0"
                            >
                              {priorityLabel}
                            </Badge>
                          </div>
                          <p className="font-mono text-[11px] font-semibold text-zinc-500">
                            {order.orderNumber}
                          </p>
                        </div>
                        <div className="text-right">
                          <Badge
                            variant={
                              isApproved
                                ? "warning"
                                : isPreparing
                                ? "info"
                                : "success"
                            }
                          >
                            {isApproved
                              ? "Approved"
                              : isPreparing
                              ? "Cooking"
                              : "Ready"}
                          </Badge>
                          <div
                            className={cn(
                              "mt-1 inline-flex items-center justify-end gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold",
                              mins >= 20
                                ? "bg-rose-100 text-rose-700"
                                : mins >= 10
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                            )}
                            title={`Placed ${formatRelativeTime(order.createdAt)}`}
                            suppressHydrationWarning
                          >
                            <Clock className="h-3 w-3" />
                            <span suppressHydrationWarning><TicketTimer since={order.createdAt} /></span>
                          </div>
                        </div>
                      </div>

                      <AttentionBadge orderId={order.id} className="mt-2" />

                      {/* Customer Note if any */}
                      {order.notes && (
                        <div className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 border border-amber-100">
                          Note: {order.notes}
                        </div>
                      )}

                      {/* Items List */}
                      <div className="mt-3 divide-y divide-zinc-100 text-xs">
                        {order.items.map((item) => (
                          <div
                            key={item.id}
                            className="py-2 first:pt-0 last:pb-0"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-1.5">
                                <span className="font-bold text-zinc-900 bg-zinc-100 rounded px-1.5 py-0.5 text-[11px]">
                                  {item.quantity}x
                                </span>
                                <div>
                                  <span className="font-semibold text-zinc-800">
                                    {item.nameSnapshot}
                                  </span>
                                  {item.notes && (
                                    <p className="text-[10px] text-amber-700 italic">
                                      {item.notes}
                                    </p>
                                  )}
                                </div>
                              </div>
                              {item.kitchenStation && (
                                <span
                                  className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold text-white shadow-2xs"
                                  style={{
                                    backgroundColor:
                                      item.kitchenStation.color,
                                  }}
                                >
                                  {item.kitchenStation.code}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="mt-4 space-y-2 border-t border-zinc-100 pt-3">
                      {isApproved && (
                        <Button
                          size="sm"
                          className="w-full bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                          isLoading={updatingOrderId === order.id}
                          disabled={updatingOrderId !== null}
                          onClick={() =>
                            void changeOrderStatus(order.id, "PREPARING")
                          }
                        >
                          <Flame className="h-3.5 w-3.5" />
                          Start Cooking
                        </Button>
                      )}
                      {isPreparing && (
                        <Button
                          size="sm"
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                          isLoading={updatingOrderId === order.id}
                          disabled={updatingOrderId !== null}
                          onClick={() =>
                            void changeOrderStatus(order.id, "READY")
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark Ready
                        </Button>
                      )}
                      {isReady && servedAction(order.orderType) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full text-zinc-700 font-semibold"
                          isLoading={updatingOrderId === order.id}
                          disabled={updatingOrderId !== null}
                          onClick={() =>
                            void changeOrderStatus(order.id, "SERVED")
                          }
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                        >
                          {servedAction(order.orderType)}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ============================================================== */
        /* KITCHEN STATIONS MANAGEMENT                                    */
        /* ============================================================== */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div>
              <h2 className="text-lg font-bold text-zinc-900">
                Kitchen Stations
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Route dishes to specialized prep stations (Grill, Bar, Pastry,
                Cold Kitchen) for live order preparation.
              </p>
            </div>
            {canManage && (
              <Button
                variant="secondary"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={openCreateModal}
              >
                Add Station
              </Button>
            )}
          </div>

          {stations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
              <ChefHat className="mx-auto h-8 w-8 text-zinc-400" />
              <p className="mt-3 text-sm font-semibold text-zinc-900">
                No kitchen stations configured
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Add stations so menu items route to the right kitchen display.
              </p>
              {canManage && (
                <Button
                  className="mt-4"
                  variant="secondary"
                  size="sm"
                  onClick={openCreateModal}
                >
                  Create First Station
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {stations.map((station) => (
                <div
                  key={station.id}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                        style={{ backgroundColor: station.color }}
                      >
                        <ChefHat className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-zinc-900">
                          {station.name}
                        </h3>
                        <p className="font-mono text-xs text-zinc-500">
                          {station.code} · Order #{station.sortOrder}
                        </p>
                      </div>
                    </div>
                    <Badge variant={station.isActive ? "success" : "neutral"}>
                      {station.isActive ? "Active" : "Paused"}
                    </Badge>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-500">
                    <span>
                      {station._count.menuItems} dishes · {station._count.staff}{" "}
                      staff
                    </span>
                    {canManage && (
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => openEditModal(station)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          isLoading={deletingId === station.id}
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          onClick={() => handleDelete(station)}
                          aria-label={`Delete ${station.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingStation ? "Edit Kitchen Station" : "New Kitchen Station"}
        description="Configure station routing code and display badge color."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Station Name"
            placeholder="Pastry & Desserts"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Station Code"
              placeholder="PASTRY"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              hint="2-16 uppercase letters/digits"
              required
            />
            <Input
              label="Sort Order"
              type="number"
              min="0"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-zinc-700">
              Badge Color
            </label>
            <div className="mt-2 flex items-center gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  aria-label={`Color preset ${preset}`}
                  className="h-8 w-8 rounded-lg transition-transform hover:scale-110 cursor-pointer"
                  style={{
                    backgroundColor: preset,
                    outline:
                      color === preset ? "2px solid #18181b" : "transparent",
                    outlineOffset: "2px",
                  }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              id="station-active"
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 text-amber-600 focus:ring-amber-500"
            />
            <label
              htmlFor="station-active"
              className="text-xs font-medium text-zinc-700 cursor-pointer"
            >
              Station is active and receiving orders
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={isSubmitting}>
              {editingStation ? "Save Changes" : "Create Station"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
