"use client";

import dynamic from "next/dynamic";
import { loadJson } from "@/lib/realtime/load";
import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useState } from "react";
import { AttentionBadge } from "@/features/complaints/Attention";
import { canMoveRequest, REQUEST_KIND_META, type RequestKind, type RequestStage } from "@/lib/cx/service-requests";
import { TableVisits } from "@/features/floor-map/TableVisits";
import { useLiveData } from "@/components/realtime/hooks";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { TOPICS } from "@/lib/realtime/topics";
import {
  BellRing,
  Check,
  LayoutGrid,
  List,
  Map as MapIcon,
  Navigation,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import {
  normalizeTableShape,
  type FloorPlanTableItem,
  type FloorZoneBoundary,
  type TableStatusValue,
} from "@/lib/floor-plan";
import { cn, formatCurrency } from "@/lib/utils";

const FloorPlanDesigner = dynamic(() => import("@/components/domain/FloorPlanDesigner").then((m) => m.FloorPlanDesigner), { ssr: false });

export interface FloorTableNode {
  id: string;
  number: string;
  name: string | null;
  qrCodeToken?: string;
  capacity: number;
  zone: string;
  posX?: number;
  posY?: number;
  rotation?: number;
  shape?: string;
  isPlaced?: boolean;
  status: string;
  assignedWaiter: { id: string; name: string } | null;
  activeOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    totalAmount: number;
    createdAt: string;
  }>;
  openRequestsCount: number;
}

export interface FloorServiceRequest {
  id: string;
  type: string;
  kind: RequestKind;
  stage: RequestStage;
  message: string | null;
  status: string;
  createdAt: string;
  table: { id: string; number: string; name: string | null; zone: string };
}

const TABLE_STATUS_STYLES: Record<string, string> = {
  AVAILABLE: "border-emerald-200 bg-emerald-50/50",
  OCCUPIED: "border-amber-300 bg-amber-50/70",
  RESERVED: "border-violet-200 bg-violet-50/60",
  NEEDS_CLEANING: "border-zinc-300 bg-zinc-100/80",
};

export function FloorMapManager({
  initialTables,
  initialRequests,
  initialZonesLayout = null,
  currency,
}: {
  initialTables: FloorTableNode[];
  initialRequests: FloorServiceRequest[];
  initialZonesLayout?: unknown;
  currency: string;
}) {
  const { toast } = useToast();
  const [tables, setTables] = useState<FloorTableNode[]>(initialTables);
  const [requests, setRequests] =
    useState<FloorServiceRequest[]>(initialRequests);
  const [zonesLayout, setZonesLayout] = useState<FloorZoneBoundary[] | null>(
    Array.isArray(initialZonesLayout)
      ? (initialZonesLayout as FloorZoneBoundary[])
      : null
  );
  const [viewMode, setViewMode] = useState<"floorplan" | "cards" | "list">(
    "cards"
  );
  const [cardCols, setCardCols] = useState<2 | 3 | 4>(3);
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "AVAILABLE" | "OCCUPIED" | "RESERVED" | "NEEDS_CLEANING"
  >("ALL");
  const [updatingReqId, setUpdatingReqId] = useState<string | null>(null);
  const [clearingAll, setClearingAll] = useState(false);

  const loadFloor = async () => {
    const json = await loadJson<{ tables?: typeof tables; serviceRequests?: typeof requests; zonesLayout?: FloorZoneBoundary[] }>("/api/floor-map");
    setTables(json.tables ?? []);
    setRequests(json.serviceRequests ?? []);
    if (Array.isArray(json.zonesLayout)) setZonesLayout(json.zonesLayout);
  };

  const refreshFloor = useLiveData(TOPICS.floor, loadFloor);

  const handleRequest = async (
    requestId: string,
    stage: "ACKNOWLEDGED" | "ON_THE_WAY" | "COMPLETED"
  ) => {
    setUpdatingReqId(requestId);
    try {
      const res = await fetch(`/api/service-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        toast({
          variant: "error",
          title: "Update failed",
          description:
            err?.error?.message ??
            "Could not update assistance request. Please try again.",
        });
        return;
      }
      await refreshFloor();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("tableos-live-sync"));
      }
      toast({
        variant: "success",
        title:
          status === "ACKNOWLEDGED"
            ? "Staff dispatched (On Way)"
            : "Service request marked Done",
      });
    } catch {
      toast({
        variant: "error",
        title: "Connection error",
        description: "Failed to connect to the server. Please try again.",
      });
    } finally {
      setUpdatingReqId(null);
    }
  };

  const clearAllAlerts = async () => {
    setClearingAll(true);
    try {
      const res = await fetch("/api/floor-map", { method: "DELETE" });
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not clear alerts",
          description: "Please try again.",
        });
        return;
      }
      await refreshFloor();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("tableos-live-sync"));
      }
      toast({
        variant: "success",
        title: "All assistance alerts cleared",
      });
    } catch {
      toast({
        variant: "error",
        title: "Connection error",
        description: "Failed to connect to the server.",
      });
    } finally {
      setClearingAll(false);
    }
  };

  const totalTables = tables.length;
  const occupiedCount = tables.filter(
    (t) => t.activeOrders.length > 0 || t.status === "OCCUPIED"
  ).length;
  const activeOrdersTotal = tables.reduce(
    (sum, t) => sum + t.activeOrders.length,
    0
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900">
            Live Restaurant Floor Map
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Real-time table occupancy, active orders, waiter assignments, and
            live customer assistance alerts.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto">
          <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer",
                viewMode === "cards"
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
                "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer",
                viewMode === "list"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              )}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("floorplan")}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer",
                viewMode === "floorplan"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              )}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Floor Plan
            </button>
          </div>
          <RefreshButton onRefresh={refreshFloor} label="Refresh Floor" />
        </div>
      </div>

      {/* Compact Floor Metrics */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Tables
          </p>
          <p className="mt-0.5 text-sm font-bold text-zinc-900"><AnimatedCounter value={totalTables} /></p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Occupancy
          </p>
          <p className="mt-0.5 text-sm font-bold text-amber-700">
            <AnimatedCounter value={`${occupiedCount} / ${totalTables}`} />
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Active Orders
          </p>
          <p className="mt-0.5 text-sm font-bold text-zinc-900">
            <AnimatedCounter value={activeOrdersTotal} />
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-2xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Waiter Alerts
          </p>
          <p className="mt-0.5 text-sm font-bold text-rose-600">
            <AnimatedCounter value={requests.length} />
          </p>
        </div>
      </div>

      {/* Live Assistance Alerts */}
      {requests.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-rose-900">
              <BellRing className="h-4 w-4 animate-bounce text-rose-600" />
              Active Customer Assistance Alerts ({requests.length})
            </h2>
            <Button
              size="sm"
              variant="danger"
              isLoading={clearingAll}
              disabled={updatingReqId !== null || clearingAll}
              onClick={() => void clearAllAlerts()}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            >
              Clear All Alerts
            </Button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-200 bg-white p-3.5 text-xs shadow-2xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-zinc-900 text-sm">
                      Table {req.table.number}
                    </span>
                    <Badge variant="danger">
                      {REQUEST_KIND_META[req.kind].label}
                    </Badge>
                    {req.stage !== "REQUESTED" && (
                      <Badge variant="warning">{req.stage === "ON_THE_WAY" ? "Staff On Way" : "Seen"}</Badge>
                    )}
                  </div>
                  {req.message && (
                    <p className="text-zinc-600 line-clamp-2">{req.message}</p>
                  )}
                  <p className="text-[10px] text-zinc-400">
                    <TimeAgo date={req.createdAt} />
                  </p>
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2 self-end sm:self-center">
                  {canMoveRequest(req.stage, "ACKNOWLEDGED") && (
                    <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs font-semibold" disabled={updatingReqId !== null} onClick={() => void handleRequest(req.id, "ACKNOWLEDGED")}>Seen</Button>
                  )}
                  {canMoveRequest(req.stage, "ON_THE_WAY") && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 min-w-[88px] px-2.5 text-xs font-semibold"
                      isLoading={updatingReqId === req.id}
                      disabled={updatingReqId !== null}
                      onClick={() => void handleRequest(req.id, "ON_THE_WAY")}
                      leftIcon={<Navigation className="h-3.5 w-3.5" />}
                    >
                      On Way
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    className="h-8 min-w-[80px] px-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                    isLoading={updatingReqId === req.id}
                    disabled={updatingReqId !== null}
                    onClick={() => void handleRequest(req.id, "COMPLETED")}
                    leftIcon={<Check className="h-3.5 w-3.5" />}
                  >
                    Done
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <TableVisits currency={currency} />

      {/* Status Filter Bar & Column Controls for Card/List */}
      {viewMode !== "floorplan" && (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: `All Tables (${tables.length})` },
                { id: "AVAILABLE", label: "Available" },
                { id: "OCCUPIED", label: "Occupied" },
                { id: "RESERVED", label: "Reserved" },
                { id: "NEEDS_CLEANING", label: "Cleaning" },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={cn(
                  "h-8 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer",
                  statusFilter === st.id
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                )}
              >
                {st.label}
              </button>
            ))}
          </div>

          {viewMode === "cards" && (
            <div className="inline-flex self-end items-center gap-1 rounded-xl border border-zinc-200 bg-white p-0.5 text-[11px] font-semibold">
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
        </div>
      )}

      {/* Visual Floor Grid / Interactive 2D Floor Plan */}
      {viewMode === "floorplan" ? (
        <FloorPlanDesigner
          tables={tables.map((t): FloorPlanTableItem => {
            const effectiveStatus = (
              t.activeOrders.length > 0 && t.status === "AVAILABLE"
                ? "OCCUPIED"
                : t.status
            ) as TableStatusValue;
            return {
              id: t.id,
              number: t.number,
              name: t.name,
              qrCodeToken: t.qrCodeToken ?? "",
              capacity: t.capacity,
              zone: t.zone,
              posX: t.posX ?? 0,
              posY: t.posY ?? 0,
              rotation: t.rotation ?? 0,
              shape: normalizeTableShape(t.shape),
              isPlaced: t.isPlaced ?? true,
              status: effectiveStatus,
              assignedWaiterId: t.assignedWaiter?.id ?? null,
              assignedWaiter: t.assignedWaiter
                ? { ...t.assignedWaiter, role: "WAITER" }
                : null,
              activeOrdersCount: t.activeOrders.length,
              openRequestsCount: t.openRequestsCount,
              activeBill: t.activeOrders.reduce((s, o) => s + o.totalAmount, 0),
            };
          })}
          savedZones={zonesLayout}
          canManage={false}
          currency={currency}
          defaultMode="live"
          onStatusChange={async (t, nextStatus) => {
            const res = await fetch(`/api/tables/${t.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: nextStatus }),
            });
            if (res.ok) {
              await refreshFloor();
              toast({
                variant: "success",
                title: `Table ${t.number} marked ${nextStatus.replaceAll("_", " ")}`,
              });
            }
          }}
        />
      ) : tables.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center shadow-xs">
          <p className="text-sm font-semibold text-zinc-800">
            No tables configured yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Add tables in the Tables &amp; QR section to monitor them here.
          </p>
        </div>
      ) : viewMode === "list" ? (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Table</th>
                <th className="px-4 py-2.5">Zone</th>
                <th className="px-4 py-2.5">Seats</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Waiter</th>
                <th className="px-4 py-2.5 text-right">Active Orders</th>
              </tr>
            </thead>
            <AnimatedList as="tbody" resetKey={statusFilter} className="motion-stagger divide-y divide-zinc-100">
              {tables
                .filter((t) => {
                  const eff =
                    t.activeOrders.length > 0 && t.status === "AVAILABLE"
                      ? "OCCUPIED"
                      : t.status;
                  return statusFilter === "ALL" || eff === statusFilter;
                })
                .map((t) => {
                  const eff =
                    t.activeOrders.length > 0 && t.status === "AVAILABLE"
                      ? "OCCUPIED"
                      : t.status;
                  const activeBill = t.activeOrders.reduce(
                    (s, o) => s + o.totalAmount,
                    0
                  );
                  return (
                    <tr key={t.id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-2.5 font-bold text-zinc-900 whitespace-nowrap">
                        Table {t.number} <AttentionBadge tableId={t.id} />
                      </td>
                      <td className="px-4 py-2.5 text-zinc-600 whitespace-nowrap">
                        {t.zone}
                      </td>
                      <td className="px-4 py-2.5 text-zinc-600 whitespace-nowrap">
                        {t.capacity}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <Badge
                          variant={
                            eff === "AVAILABLE"
                              ? "success"
                              : eff === "OCCUPIED"
                              ? "danger"
                              : eff === "NEEDS_CLEANING"
                              ? "warning"
                              : "info"
                          }
                        >
                          {eff.replaceAll("_", " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-600 whitespace-nowrap">
                        {t.assignedWaiter?.name ?? "Unassigned"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-zinc-900 whitespace-nowrap">
                        {t.activeOrders.length}
                        {activeBill > 0
                          ? ` (${formatCurrency(activeBill, currency)})`
                          : ""}
                      </td>
                    </tr>
                  );
                })}
            </AnimatedList>
          </table>
        </div>
      ) : (
        <AnimatedList
          resetKey={`${statusFilter}:${cardCols}`}
          className={cn(
            "motion-stagger grid grid-cols-1 gap-4",
            cardCols === 2
              ? "sm:grid-cols-2"
              : cardCols === 3
              ? "sm:grid-cols-2 lg:grid-cols-3"
              : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          )}
        >
          {tables
            .filter((t) => {
              const eff =
                t.activeOrders.length > 0 && t.status === "AVAILABLE"
                  ? "OCCUPIED"
                  : t.status;
              return statusFilter === "ALL" || eff === statusFilter;
            })
            .map((t) => {
            const effectiveStatus =
              t.activeOrders.length > 0 && t.status === "AVAILABLE"
                ? "OCCUPIED"
                : t.status;
            const activeBill = t.activeOrders.reduce(
              (sum, o) => sum + o.totalAmount,
              0
            );
            return (
              <div
                key={t.id}
                data-state={`${effectiveStatus}:${t.openRequestsCount}`}
                className={cn(
                  "motion-card rounded-2xl border p-4 shadow-xs",
                  TABLE_STATUS_STYLES[effectiveStatus] ?? "border-zinc-200 bg-white",
                  t.openRequestsCount > 0 && "ring-2 ring-rose-500"
                )}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-bold text-zinc-900">
                      Table {t.number}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      {t.name || t.zone} ·{" "}
                      <span className="inline-flex items-center gap-0.5">
                        <Users className="h-3 w-3" /> {t.capacity}
                      </span>
                    </p>
                    <AttentionBadge tableId={t.id} className="mt-1.5" />
                  </div>
                  <Badge
                    variant={
                      t.status === "AVAILABLE"
                        ? "success"
                        : t.status === "OCCUPIED"
                        ? "warning"
                        : "neutral"
                    }
                  >
                    {t.status}
                  </Badge>
                </div>

                <div className="mt-2 flex flex-wrap gap-1 empty:hidden">
                  {t.activeOrders.some((o) => o.status === "READY") && (
                    <span className="rounded-lg bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                      Food ready
                    </span>
                  )}
                  {initialRequests.some((r) => r.table.id === t.id && r.type === "BILL") && (
                    <span className="rounded-lg bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                      Bill requested
                    </span>
                  )}
                </div>

                <div className="mt-3 space-y-1 text-xs text-zinc-600">
                  <p>
                    Waiter:{" "}
                    <span className="font-semibold text-zinc-800">
                      {t.assignedWaiter?.name ?? "Unassigned"}
                    </span>
                  </p>
                  <p>
                    Active Orders:{" "}
                    <span className="font-semibold text-zinc-800">
                      {t.activeOrders.length}
                    </span>
                    {activeBill > 0 && (
                      <span className="ml-1 font-bold text-amber-800">
                        ({formatCurrency(activeBill, currency)})
                      </span>
                    )}
                  </p>
                </div>

                {t.openRequestsCount > 0 && (
                  <p className="mt-2 rounded-lg bg-rose-100 px-2 py-1 text-[11px] font-bold text-rose-800">
                    {t.openRequestsCount} active assistance alert!
                  </p>
                )}
              </div>
            );
          })}
        </AnimatedList>
      )}
    </div>
  );
}
