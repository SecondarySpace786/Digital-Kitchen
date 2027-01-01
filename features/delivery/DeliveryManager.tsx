"use client";

import { fetchOnce } from "@/lib/request-key";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { AnimatedList } from "@/components/motion/AnimatedList";
import React, { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  BarChart3,
  Bike,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  MapPin,
  MessageSquare,
  PackageCheck,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  Timer,
  Truck,
  UserCheck,
} from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { AttentionBadge } from "@/features/complaints/Attention";
import { cn, formatCurrency } from "@/lib/utils";
import type { getDeliveryWorkspaceData } from "@/services/delivery.service";

export type DeliveryWorkspaceData = Awaited<
  ReturnType<typeof getDeliveryWorkspaceData>
>;
type DeliveryRow = DeliveryWorkspaceData["deliveries"][number];
type RiderRow = DeliveryWorkspaceData["riders"][number];

const DELIVERY_STATUS_FILTERS = [
  "ALL",
  "PENDING",
  "PREPARING",
  "READY_FOR_PICKUP",
  "ASSIGNED",
  "PICKED_UP",
  "ON_THE_WAY",
  "DELIVERED",
  "CANCELLED",
  "FAILED",
] as const;

const STATUS_BADGE_VARIANT: Record<
  string,
  "warning" | "info" | "success" | "neutral" | "danger"
> = {
  PENDING: "warning",
  PREPARING: "info",
  READY_FOR_PICKUP: "info",
  ASSIGNED: "info",
  PICKED_UP: "warning",
  ON_THE_WAY: "warning",
  DELIVERED: "success",
  CANCELLED: "danger",
  FAILED: "danger",
};

const RIDER_AVAILABILITY_VARIANT: Record<
  string,
  "success" | "warning" | "neutral"
> = {
  AVAILABLE: "success",
  BUSY: "warning",
  OFFLINE: "neutral",
};

const ALL_PAYMENT_OPTIONS = [
  "CASH",
  "CARD",
  "EASYPAISA",
  "JAZZCASH",
  "BANK_TRANSFER",
  "APPLE_PAY",
  "GOOGLE_PAY",
] as const;

function formatStatusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

export function DeliveryManager({
  initialData,
  canManage,
}: {
  initialData: DeliveryWorkspaceData;
  canManage: boolean;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<DeliveryWorkspaceData>(initialData);
  const [activeTab, setActiveTab] = useState<
    "overview" | "deliveries" | "riders" | "performance" | "settings"
  >("overview");
  const [range, setRange] = useState<"daily" | "weekly" | "monthly" | "all">(
    "monthly"
  );
  const [refreshing, setRefreshing] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [deliveryQrDataUrl, setDeliveryQrDataUrl] = useState("");

  // Deliveries filter state
  const [statusFilter, setStatusFilter] =
    useState<(typeof DELIVERY_STATUS_FILTERS)[number]>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDelivery, setSelectedDelivery] = useState<DeliveryRow | null>(
    null
  );
  const [detailNotes, setDetailNotes] = useState("");
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [chatMessages, setChatMessages] = useState<
    Array<{
      id: string;
      senderType: "CUSTOMER" | "RIDER";
      senderName: string;
      message: string;
      createdAt: string;
    }>
  >([]);
  const [chatReply, setChatReply] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const loadChat = async () => {
    const id = selectedDelivery?.id;
    if (!id) return;
    const res = await fetch(`/api/delivery/${id}/chat`, { cache: "no-store" });
    if (!res.ok) return;
    const body = await res.json();
    if (Array.isArray(body.messages)) setChatMessages(body.messages);
  };
  const refreshChat = useLiveData(TOPICS.deliveryChat, loadChat);
  const selectedDeliveryId = selectedDelivery?.id;

  useEffect(() => {
    void refreshChat().catch(() => {});
  }, [selectedDeliveryId, refreshChat]);

  const handleSendRiderReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDelivery || !chatReply.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      const res = await fetch(`/api/delivery/${selectedDelivery.id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: chatReply.trim() }),
      });
      if (res.ok) {
        const body = await res.json();
        setChatReply("");
        if (body.message) {
          setChatMessages((prev) => [...prev, body.message]);
        }
      } else {
        toast({ variant: "error", title: "Could not send reply" });
      }
    } finally {
      setSendingChat(false);
    }
  };

  // New Delivery Order Modal
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [newCustEmail, setNewCustEmail] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newPayMethod, setNewPayMethod] = useState("CASH");
  const [newPayStatus, setNewPayStatus] = useState<"PENDING" | "SUCCEEDED">(
    "PENDING"
  );
  const [newRiderId, setNewRiderId] = useState("");
  const [newOrderNotes, setNewOrderNotes] = useState("");
  const [newItemCart, setNewItemCart] = useState<Record<string, number>>({});
  const [creatingOrder, setCreatingOrder] = useState(false);

  // Rider Modal & Profile Modal
  const [riderModalOpen, setRiderModalOpen] = useState(false);
  const [editingRider, setEditingRider] = useState<RiderRow | null>(null);
  const [riderName, setRiderName] = useState("");
  const [riderPhone, setRiderPhone] = useState("");
  const [riderPhotoUrl, setRiderPhotoUrl] = useState("");
  const [riderVehicle, setRiderVehicle] = useState("Motorcycle");
  const [riderReg, setRiderReg] = useState("");
  const [riderAvail, setRiderAvail] = useState<
    "AVAILABLE" | "BUSY" | "OFFLINE"
  >("AVAILABLE");
  const [riderActive, setRiderActive] = useState(true);
  const [savingRider, setSavingRider] = useState(false);
  const [profileRider, setProfileRider] = useState<RiderRow | null>(null);

  // Settings form state
  const [setEnabled, setSetEnabled] = useState(initialData.settings.isEnabled);
  const [setDefaultFee, setSetDefaultFee] = useState(
    String(initialData.settings.defaultFee)
  );
  const [setMinOrder, setSetMinOrder] = useState(
    String(initialData.settings.minOrderAmount)
  );
  const [setFreeThreshold, setSetFreeThreshold] = useState(
    initialData.settings.freeDeliveryThreshold
      ? String(initialData.settings.freeDeliveryThreshold)
      : ""
  );
  const [setEstMins, setSetEstMins] = useState(
    String(initialData.settings.estimatedMinutes)
  );
  const [setHours, setSetHours] = useState(initialData.settings.availableHours);
  const [setAreaFees, setSetAreaFees] = useState<
    Array<{ area: string; fee: string }>
  >(() =>
    (initialData.settings.areaFees ?? []).map((af) => ({
      area: af.area,
      fee: String(af.fee),
    }))
  );
  const [setPayOpts, setSetPayOpts] = useState<string[]>(
    initialData.settings.paymentOptions
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const rangeRef = useRef(range);
  const settingsDirtyRef = useRef(false);

  const loadData = async () => {
    const res = await fetch(`/api/delivery?range=${rangeRef.current}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Delivery data request failed.");
    const fresh = (await res.json()) as DeliveryWorkspaceData;
    setData(fresh);
    setSelectedDelivery(
      (current) => current && (fresh.deliveries.find((d) => d.id === current.id) ?? current)
    );
    if (!settingsDirtyRef.current) applySettings(fresh.settings);
  };

  const applySettings = (settings: DeliveryWorkspaceData["settings"]) => {
    setSetEnabled(settings.isEnabled);
    setSetDefaultFee(String(settings.defaultFee));
    setSetMinOrder(String(settings.minOrderAmount));
    setSetFreeThreshold(
      settings.freeDeliveryThreshold ? String(settings.freeDeliveryThreshold) : ""
    );
    setSetEstMins(String(settings.estimatedMinutes));
    setSetHours(settings.availableHours);
    setSetAreaFees((settings.areaFees ?? []).map((af) => ({ area: af.area, fee: String(af.fee) })));
    setSetPayOpts(settings.paymentOptions);
  };

  const refreshData = useLiveData(TOPICS.delivery, loadData);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
      toast({ variant: "success", title: "Delivery data refreshed" });
    } catch {
      toast({ variant: "error", title: "Could not refresh deliveries" });
    } finally {
      setRefreshing(false);
    }
  };

  const handleRangeChange = (
    next: "daily" | "weekly" | "monthly" | "all"
  ) => {
    setRange(next);
    rangeRef.current = next;
    void refreshData().catch(() => {});
  };

  const filteredDeliveries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.deliveries.filter((d) => {
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      if (q) {
        const hay = [
          d.deliveryCode,
          d.orderNumber,
          d.customerName,
          d.customerPhone,
          d.deliveryAddress,
          d.rider?.name ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.deliveries, statusFilter, searchQuery]);

  const updateDelivery = async (
    deliveryId: string,
    payload: {
      status?: string;
      riderId?: string | null;
      notes?: string | null;
      paymentStatus?: string;
    }
  ) => {
    setSavingDelivery(true);
    try {
      const res = await fetch(`/api/delivery/${deliveryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Update failed",
          description: body?.error?.message ?? "Could not update delivery.",
        });
        return;
      }
      await refreshData();
      toast({
        variant: "success",
        title: "Delivery updated",
      });
    } finally {
      setSavingDelivery(false);
    }
  };

  const handleCreateDeliveryOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = Object.entries(newItemCart)
      .filter(([, qty]) => qty > 0)
      .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));

    if (items.length === 0) {
      toast({
        variant: "error",
        title: "Select menu items",
        description: "Add at least one item to the delivery order.",
      });
      return;
    }

    setCreatingOrder(true);
    try {
      const res = await fetchOnce("/api/delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: newCustName.trim(),
          customerPhone: newCustPhone.trim(),
          customerEmail: newCustEmail.trim(),
          deliveryAddress: newAddress.trim(),
          paymentMethod: newPayMethod,
          paymentStatus: newPayStatus,
          riderId: newRiderId || undefined,
          notes: newOrderNotes.trim(),
          items,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not create delivery order",
          description: body?.error?.message ?? "Please check the order details.",
        });
        return;
      }

      setNewOrderOpen(false);
      setNewCustName("");
      setNewCustPhone("");
      setNewCustEmail("");
      setNewAddress("");
      setNewRiderId("");
      setNewOrderNotes("");
      setNewItemCart({});
      await refreshData();
      toast({
        variant: "success",
        title: "Delivery Order Created",
        description: `Order ${body.delivery?.deliveryCode ?? ""} added to queue.`,
      });
    } finally {
      setCreatingOrder(false);
    }
  };

  const openRiderForm = (rider?: RiderRow) => {
    if (rider) {
      setEditingRider(rider);
      setRiderName(rider.name);
      setRiderPhone(rider.phone);
      setRiderPhotoUrl(rider.photoUrl ?? "");
      setRiderVehicle(rider.vehicleType);
      setRiderReg(rider.vehicleReg ?? "");
      setRiderAvail(rider.availability);
      setRiderActive(rider.isActive);
    } else {
      setEditingRider(null);
      setRiderName("");
      setRiderPhone("");
      setRiderPhotoUrl("");
      setRiderVehicle("Motorcycle");
      setRiderReg("");
      setRiderAvail("AVAILABLE");
      setRiderActive(true);
    }
    setRiderModalOpen(true);
  };

  const handleSaveRider = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRider(true);
    try {
      const res = await fetch("/api/delivery/riders", {
        method: editingRider ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingRider ? { id: editingRider.id } : {}),
          name: riderName.trim(),
          phone: riderPhone.trim(),
          photoUrl: riderPhotoUrl.trim(),
          vehicleType: riderVehicle.trim() || "Motorcycle",
          vehicleReg: riderReg.trim(),
          availability: riderAvail,
          isActive: riderActive,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not save rider",
          description: body?.error?.message ?? "Please verify rider details.",
        });
        return;
      }
      setRiderModalOpen(false);
      await refreshData();
      toast({
        variant: "success",
        title: editingRider ? "Rider updated" : "Rider added",
      });
    } finally {
      setSavingRider(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/delivery/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isEnabled: setEnabled,
          defaultFee: Number(setDefaultFee) || 0,
          minOrderAmount: Number(setMinOrder) || 0,
          freeDeliveryThreshold: setFreeThreshold
            ? Number(setFreeThreshold)
            : null,
          estimatedMinutes: Number(setEstMins) || 35,
          availableHours: setHours.trim() || "11:00 AM - 11:00 PM",
          areaFees: setAreaFees
            .filter((af) => af.area.trim().length > 0)
            .map((af) => ({
              area: af.area.trim(),
              fee: Math.max(0, Number(af.fee) || 0),
            })),
          paymentOptions: setPayOpts,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not save delivery settings",
          description: body?.error?.message ?? "Please verify the fields.",
        });
        return;
      }
      settingsDirtyRef.current = false;
      await refreshData();
      toast({
        variant: "success",
        title: "Delivery Settings Saved",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const activeRiders = data.riders.filter((r) => r.isActive);

  const openDeliveryQrModal = async () => {
    setQrModalOpen(true);
    try {
      const url = `${window.location.origin}/delivery/${data.restaurantSlug}`;
      const png = await QRCode.toDataURL(url, { width: 320, margin: 2 });
      setDeliveryQrDataUrl(png);
    } catch {
      // Ignore QR generation error
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Top Actions */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight text-zinc-900">
            <Truck className="h-5 w-5 text-amber-600 shrink-0" />
            Delivery Management
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Manage delivery orders, riders, live dispatch, performance analytics,
            and delivery rules.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center shrink-0">
          <a
            href={`/delivery/${data.restaurantSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 whitespace-nowrap transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            Open Delivery Link
          </a>
          <Button
            size="sm"
            variant="outline"
            className="h-9 justify-center whitespace-nowrap"
            onClick={() => void openDeliveryQrModal()}
            leftIcon={<QrCode className="h-3.5 w-3.5" />}
          >
            QR Code
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="h-9 justify-center whitespace-nowrap"
            onClick={() => setNewOrderOpen(true)}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
          >
            New Delivery Order
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 justify-center whitespace-nowrap"
            disabled={refreshing}
            onClick={() => void handleManualRefresh()}
            leftIcon={
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
            }
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {/* Sub-Navigation Tabs + Full-Width Filter Bar */}
      <div className="space-y-3 border-b border-zinc-200 pb-3">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {(
            [
              { id: "overview", label: "Overview", icon: BarChart3 },
              {
                id: "deliveries",
                label: `Deliveries (${data.deliveries.length})`,
                icon: PackageCheck,
              },
              {
                id: "riders",
                label: `Riders (${data.riders.length})`,
                icon: Bike,
              },
              { id: "performance", label: "Performance", icon: Timer },
              ...(canManage
                ? [{ id: "settings" as const, label: "Delivery Settings", icon: Settings2 }]
                : []),
            ] as Array<{
              id: "overview" | "deliveries" | "riders" | "performance" | "settings";
              label: string;
              icon: React.ComponentType<{ className?: string }>;
            }>
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer",
                  activeTab === tab.id
                    ? "bg-zinc-900 text-white"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {(activeTab === "overview" || activeTab === "performance") && (
          <div className="grid w-full grid-cols-4 gap-1 rounded-xl border border-zinc-200 bg-white p-1 shadow-2xs">
            {(
              [
                { id: "daily", label: "Daily" },
                { id: "weekly", label: "Weekly" },
                { id: "monthly", label: "Monthly" },
                { id: "all", label: "All Time" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleRangeChange(opt.id)}
                className={cn(
                  "h-8 rounded-lg px-2 text-xs font-semibold transition-colors cursor-pointer",
                  range === opt.id
                    ? "bg-amber-600 text-white"
                    : "text-zinc-600 hover:bg-zinc-100"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="motion-stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              {
                label: "Total Deliveries",
                value: String(data.overview.totalDeliveries),
              },
              {
                label: "Active Deliveries",
                value: String(data.overview.activeDeliveries),
              },
              {
                label: "Pending Queue",
                value: String(data.overview.pendingDeliveries),
              },
              {
                label: "Completed",
                value: String(data.overview.completedDeliveries),
              },
              {
                label: "Cancelled / Failed",
                value: `${data.overview.cancelledDeliveries} / ${data.overview.failedDeliveries}`,
              },
              {
                label: "Delivery Revenue",
                value: formatCurrency(data.overview.totalRevenue, data.currency),
              },
              {
                label: "Total Delivery Fees",
                value: formatCurrency(
                  data.overview.totalDeliveryFees,
                  data.currency
                ),
              },
              {
                label: "Avg Delivery Time",
                value:
                  data.overview.avgDeliveryMinutes > 0
                    ? `${data.overview.avgDeliveryMinutes} mins`
                    : "—",
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
              >
                <p className="text-[11px] font-medium text-zinc-500">
                  {kpi.label}
                </p>
                <p className="mt-1 text-xl font-extrabold text-zinc-900">
                  <AnimatedCounter value={kpi.value} />
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-zinc-900">
                Active Delivery Queue
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab("deliveries")}
                className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
              >
                View all deliveries →
              </button>
            </div>
            {data.deliveries.filter(
              (d) => !["DELIVERED", "CANCELLED", "FAILED"].includes(d.status)
            ).length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No active deliveries right now. Click &ldquo;New Delivery
                Order&rdquo; to dispatch one.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {data.deliveries
                  .filter(
                    (d) =>
                      !["DELIVERED", "CANCELLED", "FAILED"].includes(d.status)
                  )
                  .slice(0, 6)
                  .map((d) => (
                    <div
                      key={d.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-zinc-900">
                            {d.deliveryCode}
                          </span>
                          <Badge variant={STATUS_BADGE_VARIANT[d.status] ?? "neutral"}>
                            {formatStatusLabel(d.status)}
                          </Badge>
                          <AttentionBadge deliveryId={d.id} />
                        </div>
                        <p className="font-semibold text-zinc-800">
                          {d.customerName} · {d.customerPhone}
                        </p>
                        <p className="truncate text-zinc-500">
                          {d.deliveryAddress}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Rider:{" "}
                          <span className="font-semibold text-zinc-800">
                            {d.rider ? d.rider.name : "Unassigned"}
                          </span>
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedDelivery(d);
                          setDetailNotes(d.notes ?? "");
                        }}
                      >
                        Details
                      </Button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DELIVERIES MANAGEMENT */}
      {activeTab === "deliveries" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap gap-1.5">
              {DELIVERY_STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                    statusFilter === st
                      ? "bg-zinc-900 text-white"
                      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                  )}
                >
                  {formatStatusLabel(st)}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, customer, address, rider..."
                className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-xs outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-3.5 py-3">Delivery / Order</th>
                  <th className="px-3.5 py-3">Customer</th>
                  <th className="px-3.5 py-3">Address</th>
                  <th className="px-3.5 py-3">Rider</th>
                  <th className="px-3.5 py-3">Amount &amp; Fee</th>
                  <th className="px-3.5 py-3">Payment</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3">Timings</th>
                  <th className="px-3.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <AnimatedList as="tbody" className="motion-stagger divide-y divide-zinc-100">
                {filteredDeliveries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-10 text-center text-zinc-500"
                    >
                      No deliveries match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredDeliveries.map((d) => (
                    <tr key={d.id} className="hover:bg-zinc-50/70">
                      <td className="px-3.5 py-3">
                        <p className="font-mono font-bold text-zinc-900">
                          {d.deliveryCode}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {d.orderNumber}
                        </p>
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="font-semibold text-zinc-900">
                          {d.customerName}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {d.customerPhone}
                        </p>
                        <AttentionBadge deliveryId={d.id} />
                      </td>
                      <td className="px-3.5 py-3 max-w-48 truncate text-zinc-600">
                        {d.deliveryAddress}
                      </td>
                      <td className="px-3.5 py-3">
                        <select
                          aria-label={`Assign rider for ${d.deliveryCode}`}
                          disabled={savingDelivery}
                          value={d.rider?.id ?? ""}
                          onChange={(e) =>
                            void updateDelivery(d.id, {
                              riderId: e.target.value || null,
                            })
                          }
                          className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-800 outline-none focus:border-amber-500"
                        >
                          <option value="">Unassigned</option>
                          {activeRiders.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} ({r.availability})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="font-bold text-zinc-900">
                          {formatCurrency(d.orderAmount, data.currency)}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Fee: {formatCurrency(d.deliveryFee, data.currency)}
                        </p>
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="font-medium text-zinc-800">
                          {d.paymentMethod.replaceAll("_", " ")}
                        </p>
                        <Badge
                          variant={
                            d.paymentStatus === "SUCCEEDED"
                              ? "success"
                              : "warning"
                          }
                        >
                          {d.paymentStatus}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-3">
                        <Badge
                          variant={STATUS_BADGE_VARIANT[d.status] ?? "neutral"}
                        >
                          {formatStatusLabel(d.status)}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-3 text-[11px] text-zinc-500">
                        <p>
                          Ordered:{" "}
                          {new Date(d.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                        <p>
                          {d.actualDeliveryAt
                            ? `Done: ${new Date(
                                d.actualDeliveryAt
                              ).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}`
                            : d.estimatedDeliveryAt
                            ? `ETA: ${new Date(
                                d.estimatedDeliveryAt
                              ).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}`
                            : `${d.estimatedMinutes}m`}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedDelivery(d);
                            setDetailNotes(d.notes ?? "");
                          }}
                          leftIcon={<Eye className="h-3.5 w-3.5" />}
                        >
                          Details
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </AnimatedList>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: RIDERS */}
      {activeTab === "riders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              Manage delivery riders, vehicle details, availability, and
              individual delivery histories.
            </p>
            {canManage && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => openRiderForm()}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Add Rider
              </Button>
            )}
          </div>

          {data.riders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center text-xs text-zinc-500">
              No delivery riders added yet.
            </div>
          ) : (
            <AnimatedList className="motion-stagger grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data.riders.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs text-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-zinc-900">
                          {r.name}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {r.riderCode}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={
                            RIDER_AVAILABILITY_VARIANT[r.availability] ??
                            "neutral"
                          }
                        >
                          {r.availability}
                        </Badge>
                        {!r.isActive && <Badge variant="danger">Inactive</Badge>}
                      </div>
                    </div>
                    <p className="flex items-center gap-1.5 text-zinc-600">
                      <Phone className="h-3.5 w-3.5 text-amber-600" />
                      {r.phone}
                    </p>
                    <p className="flex items-center gap-1.5 text-zinc-600">
                      <Bike className="h-3.5 w-3.5 text-amber-600" />
                      {r.vehicleType}
                      {r.vehicleReg ? ` · ${r.vehicleReg}` : ""}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Deliveries: {r.completedDeliveries} completed /{" "}
                      {r.totalDeliveries} total · Joined{" "}
                      {new Date(r.joinedAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setProfileRider(r)}
                        leftIcon={<UserCheck className="h-3.5 w-3.5" />}
                      >
                        History
                      </Button>
                      <a
                        href={`/rider/${r.riderCode}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 text-xs font-semibold text-amber-400 hover:bg-zinc-800 transition-colors"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Rider Portal
                      </a>
                    </div>
                    {canManage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openRiderForm(r)}
                        leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      >
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </AnimatedList>
          )}
        </div>
      )}

      {/* TAB 4: PERFORMANCE */}
      {activeTab === "performance" && (
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Rider</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Completed</th>
                <th className="px-4 py-3">Failed</th>
                <th className="px-4 py-3">Cancelled</th>
                <th className="px-4 py-3">Avg Delivery Time</th>
                <th className="px-4 py-3">Fees Collected</th>
              </tr>
            </thead>
            <AnimatedList as="tbody" className="motion-stagger divide-y divide-zinc-100">
              {data.riderPerformance.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    No rider performance data for this period.
                  </td>
                </tr>
              ) : (
                data.riderPerformance.map((rp) => (
                  <tr key={rp.id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-zinc-900">{rp.name}</p>
                      <p className="text-[11px] text-zinc-500">
                        {rp.riderCode} · {rp.vehicleType}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          RIDER_AVAILABILITY_VARIANT[rp.availability] ??
                          "neutral"
                        }
                      >
                        {rp.availability}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      {rp.totalDeliveries}
                    </td>
                    <td className="px-4 py-3 font-bold text-emerald-700">
                      {rp.completedDeliveries}
                    </td>
                    <td className="px-4 py-3 text-rose-600">
                      {rp.failedDeliveries}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {rp.cancelledDeliveries}
                    </td>
                    <td className="px-4 py-3">
                      {rp.avgDeliveryMinutes > 0
                        ? `${rp.avgDeliveryMinutes} mins`
                        : "—"}
                    </td>
                    <td className="px-4 py-3 font-bold text-zinc-900">
                      {formatCurrency(rp.totalDeliveryFees, data.currency)}
                    </td>
                  </tr>
                ))
              )}
            </AnimatedList>
          </table>
        </div>
      )}

      {/* TAB 5: DELIVERY SETTINGS */}
      {activeTab === "settings" && canManage && (
        <form
          onSubmit={handleSaveSettings}
          onChange={() => {
            settingsDirtyRef.current = true;
          }}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("button")) settingsDirtyRef.current = true;
          }}
          className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-5 max-w-3xl"
        >
          <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3">
            <div>
              <p className="text-xs font-bold text-zinc-900">
                Enable Delivery Operations
              </p>
              <p className="text-[11px] text-zinc-500">
                Allow creating and dispatching delivery orders in this
                workspace.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={setEnabled}
              onClick={() => setSetEnabled((p) => !p)}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer",
                setEnabled ? "bg-amber-600" : "bg-zinc-300"
              )}
            >
              <span
                className={cn(
                  "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                  setEnabled ? "translate-x-6" : "translate-x-1"
                )}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={`Default Delivery Fee (${data.currency})`}
              type="number"
              step="0.01"
              min={0}
              value={setDefaultFee}
              onChange={(e) => setSetDefaultFee(e.target.value)}
            />
            <Input
              label={`Minimum Order Amount (${data.currency})`}
              type="number"
              step="0.01"
              min={0}
              value={setMinOrder}
              onChange={(e) => setSetMinOrder(e.target.value)}
            />
            <Input
              label={`Free Delivery Threshold (${data.currency}, optional)`}
              type="number"
              step="0.01"
              min={0}
              value={setFreeThreshold}
              onChange={(e) => setSetFreeThreshold(e.target.value)}
              placeholder="e.g. 2000"
            />
            <Input
              label="Estimated Delivery Time (minutes)"
              type="number"
              min={5}
              max={240}
              value={setEstMins}
              onChange={(e) => setSetEstMins(e.target.value)}
            />
          </div>

          <Input
            label="Delivery Availability Hours"
            value={setHours}
            onChange={(e) => setSetHours(e.target.value)}
            placeholder="11:00 AM - 11:00 PM"
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Geofenced Delivery Zones &amp; Area Pricing
              </p>
              <button
                type="button"
                onClick={() =>
                  setSetAreaFees((prev) => [...prev, { area: "", fee: "100" }])
                }
                className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
              >
                + Add Area
              </button>
            </div>
            {setAreaFees.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                No area overrides set — Default Delivery Fee applies to all areas.
              </p>
            ) : (
              <div className="space-y-2">
                {setAreaFees.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.area}
                      onChange={(e) =>
                        setSetAreaFees((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, area: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Area name (e.g. Model Town)"
                      className="h-9 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={row.fee}
                      onChange={(e) =>
                        setSetAreaFees((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, fee: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Fee"
                      className="h-9 w-28 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSetAreaFees((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="h-9 rounded-xl border border-zinc-200 px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Delivery Payment Options
            </p>
            <div className="flex flex-wrap gap-2">
              {ALL_PAYMENT_OPTIONS.map((opt) => {
                const active = setPayOpts.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() =>
                      setSetPayOpts((prev) =>
                        prev.includes(opt)
                          ? prev.length > 1
                            ? prev.filter((x) => x !== opt)
                            : prev
                          : [...prev, opt]
                      )
                    }
                    className={cn(
                      "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                      active
                        ? "border-amber-600 bg-amber-50 text-amber-900"
                        : "border-zinc-200 bg-white text-zinc-500"
                    )}
                  >
                    {active ? "✓ " : ""}
                    {opt.replaceAll("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="secondary"
              isLoading={savingSettings}
              leftIcon={<Save className="h-4 w-4" />}
            >
              Save Delivery Settings
            </Button>
          </div>
        </form>
      )}

      {/* DELIVERY DETAILS MODAL */}
      <Modal
        open={Boolean(selectedDelivery)}
        onClose={() => setSelectedDelivery(null)}
        title={
          selectedDelivery
            ? `Delivery ${selectedDelivery.deliveryCode} (${selectedDelivery.orderNumber})`
            : "Delivery Details"
        }
      >
        {selectedDelivery && (
          <div className="max-h-[74vh] overflow-y-auto pr-1 space-y-4 text-xs">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1">
              <p className="font-bold text-zinc-900">
                {selectedDelivery.customerName} ·{" "}
                {selectedDelivery.customerPhone}
              </p>
              <p className="flex items-start gap-1.5 text-zinc-600">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
                <span>{selectedDelivery.deliveryAddress}</span>
              </p>
            </div>

            <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 px-3">
              {selectedDelivery.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between py-2"
                >
                  <span>
                    {item.quantity}× {item.nameSnapshot}
                  </span>
                  <span className="font-semibold">
                    {formatCurrency(
                      item.unitPrice * item.quantity,
                      data.currency
                    )}
                  </span>
                </div>
              ))}
              <div className="flex justify-between py-2 text-zinc-600">
                <span>Delivery Fee</span>
                <span>
                  {formatCurrency(selectedDelivery.deliveryFee, data.currency)}
                </span>
              </div>
              <div className="flex justify-between py-2 font-bold text-zinc-900">
                <span>Total</span>
                <span>
                  {formatCurrency(
                    selectedDelivery.orderAmount + selectedDelivery.deliveryFee,
                    data.currency
                  )}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-semibold text-zinc-600">
                    Assign / Reassign Rider
                  </label>
                  <button
                    type="button"
                    disabled={savingDelivery || activeRiders.length === 0}
                    onClick={() => {
                      const available =
                        activeRiders.find((r) => r.availability === "AVAILABLE") ??
                        activeRiders[0];
                      if (!available) {
                        toast({
                          variant: "info",
                          title: "No active riders available",
                        });
                        return;
                      }
                      void updateDelivery(selectedDelivery.id, {
                        riderId: available.id,
                      });
                    }}
                    className="text-[11px] font-bold text-amber-700 hover:underline disabled:opacity-40 cursor-pointer"
                  >
                    Auto-Assign Best
                  </button>
                </div>
                <select
                  disabled={savingDelivery}
                  value={selectedDelivery.rider?.id ?? ""}
                  onChange={(e) =>
                    void updateDelivery(selectedDelivery.id, {
                      riderId: e.target.value || null,
                    })
                  }
                  className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 text-xs outline-none focus:border-amber-500"
                >
                  <option value="">Unassigned</option>
                  {activeRiders.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.availability})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                  Delivery Status
                </label>
                <select
                  disabled={savingDelivery}
                  value={selectedDelivery.status}
                  onChange={(e) =>
                    void updateDelivery(selectedDelivery.id, {
                      status: e.target.value,
                    })
                  }
                  className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 text-xs outline-none focus:border-amber-500"
                >
                  {DELIVERY_STATUS_FILTERS.filter((s) => s !== "ALL").map(
                    (s) => (
                      <option key={s} value={s}>
                        {formatStatusLabel(s)}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-zinc-600">
                Internal Notes
              </label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={detailNotes}
                  onChange={(e) => setDetailNotes(e.target.value)}
                  placeholder="Gate code, landmarks, rider note..."
                  className="h-9 min-w-0 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 shrink-0 whitespace-nowrap"
                  isLoading={savingDelivery}
                  onClick={() =>
                    void updateDelivery(selectedDelivery.id, {
                      notes: detailNotes.trim(),
                    })
                  }
                >
                  Save Note
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 shrink-0 whitespace-nowrap"
                  onClick={() => {
                    const url =
                      typeof window !== "undefined"
                        ? `${window.location.origin}/track/${selectedDelivery.orderId}`
                        : `/track/${selectedDelivery.orderId}`;
                    if (typeof navigator !== "undefined" && navigator.clipboard) {
                      void navigator.clipboard.writeText(url);
                    }
                    toast({
                      variant: "success",
                      title: "Live tracking link copied",
                    });
                  }}
                >
                  Copy Tracking Link
                </Button>
              </div>
            </div>

            {/* Status Timeline */}
            <div className="space-y-2 border-t border-zinc-100 pt-3">
              <p className="font-bold text-zinc-800">Delivery Status Timeline</p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {selectedDelivery.statusHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-lg bg-zinc-50 px-2.5 py-1.5"
                  >
                    <div>
                      <span className="font-semibold text-zinc-900">
                        {formatStatusLabel(h.status)}
                      </span>
                      {h.note && (
                        <span className="ml-2 text-zinc-500">— {h.note}</span>
                      )}
                    </div>
                    <span className="text-[10px] text-zinc-400">
                      {new Date(h.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Customer ↔ Rider Live Chat */}
            <div className="space-y-2 border-t border-zinc-100 pt-3">
              <p className="flex items-center gap-1.5 font-bold text-zinc-800">
                <MessageSquare className="h-3.5 w-3.5 text-amber-600" />
                Customer ↔ Rider Live Chat
              </p>
              <div className="max-h-44 space-y-2 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                {chatMessages.length === 0 ? (
                  <p className="py-3 text-center text-[11px] text-zinc-500">
                    No customer messages yet. Send a quick update below.
                  </p>
                ) : (
                  chatMessages.map((m) => {
                    const isRider = m.senderType === "RIDER";
                    return (
                      <div
                        key={m.id}
                        className={cn(
                          "flex flex-col",
                          isRider ? "items-end" : "items-start"
                        )}
                      >
                        <div
                          className={cn(
                            "max-w-[85%] rounded-xl px-3 py-1.5 text-[11px]",
                            isRider
                              ? "bg-zinc-900 text-white"
                              : "border border-amber-200 bg-white text-zinc-800"
                          )}
                        >
                          <p className="text-[9px] font-bold opacity-75">
                            {m.senderName} ({m.senderType})
                          </p>
                          <p>{m.message}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <form onSubmit={handleSendRiderReply} className="flex gap-2">
                <input
                  type="text"
                  value={chatReply}
                  onChange={(e) => setChatReply(e.target.value)}
                  placeholder="Reply as Rider / Dispatch..."
                  className="h-9 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  isLoading={sendingChat}
                  leftIcon={<Send className="h-3.5 w-3.5" />}
                >
                  Reply
                </Button>
              </form>
            </div>
          </div>
        )}
      </Modal>

      {/* NEW DELIVERY ORDER MODAL */}
      <Modal
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        title="New Delivery Order"
        description="Creates a linked Delivery & Kitchen order."
      >
        <form onSubmit={handleCreateDeliveryOrder} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Customer Name"
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              placeholder="Ali Raza"
            />
            <Input
              label="Customer Phone"
              required
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              placeholder="03001234567"
            />
          </div>
          <Input
            label="Delivery Address"
            required
            value={newAddress}
            onChange={(e) => setNewAddress(e.target.value)}
            placeholder="House 14, Street 3, Model Town..."
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                Payment Method
              </label>
              <select
                value={newPayMethod}
                onChange={(e) => setNewPayMethod(e.target.value)}
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {data.settings.paymentOptions.map((p) => (
                  <option key={p} value={p}>
                    {p.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                Payment Status
              </label>
              <select
                value={newPayStatus}
                onChange={(e) =>
                  setNewPayStatus(e.target.value as "PENDING" | "SUCCEEDED")
                }
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="PENDING">Cash on Delivery / Pending</option>
                <option value="SUCCEEDED">Paid</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                Assign Rider (Optional)
              </label>
              <select
                value={newRiderId}
                onChange={(e) => setNewRiderId(e.target.value)}
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="">Assign later</option>
                {activeRiders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.availability})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-zinc-600">
              Select Menu Items
            </label>
            <div className="max-h-44 overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-200 px-3">
              {data.menuItems.map((m) => {
                const qty = newItemCart[m.id] ?? 0;
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between py-2"
                  >
                    <div>
                      <p className="font-semibold text-zinc-900">{m.name}</p>
                      <p className="text-[11px] text-zinc-500">
                        {formatCurrency(m.basePrice, data.currency)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setNewItemCart((prev) => ({
                            ...prev,
                            [m.id]: Math.max(0, (prev[m.id] ?? 0) - 1),
                          }))
                        }
                        className="h-7 w-7 rounded-lg border border-zinc-200 font-bold"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-bold">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setNewItemCart((prev) => ({
                            ...prev,
                            [m.id]: (prev[m.id] ?? 0) + 1,
                          }))
                        }
                        className="h-7 w-7 rounded-lg border border-zinc-200 font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <Input
            label="Delivery Notes (Optional)"
            value={newOrderNotes}
            onChange={(e) => setNewOrderNotes(e.target.value)}
            placeholder="Extra ketchup, call at gate..."
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setNewOrderOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={creatingOrder}>
              Create Delivery Order
            </Button>
          </div>
        </form>
      </Modal>

      {/* RIDER ADD / EDIT MODAL */}
      <Modal
        open={riderModalOpen}
        onClose={() => setRiderModalOpen(false)}
        title={editingRider ? `Edit Rider: ${editingRider.name}` : "Add Delivery Rider"}
      >
        <form onSubmit={handleSaveRider} className="space-y-3 text-xs">
          <Input
            label="Full Name"
            required
            value={riderName}
            onChange={(e) => setRiderName(e.target.value)}
            placeholder="Usman Tariq"
          />
          <Input
            label="Phone Number"
            required
            value={riderPhone}
            onChange={(e) => setRiderPhone(e.target.value)}
            placeholder="0321 1234567"
          />
          <ImageUploadField
            label="Rider Photo (Optional)"
            folder="riders"
            value={riderPhotoUrl}
            onChange={setRiderPhotoUrl}
            placeholder="https://... or upload rider photo"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Vehicle Type"
              required
              value={riderVehicle}
              onChange={(e) => setRiderVehicle(e.target.value)}
              placeholder="Motorcycle / Bicycle / Car"
            />
            <Input
              label="Vehicle Registration (Optional)"
              value={riderReg}
              onChange={(e) => setRiderReg(e.target.value)}
              placeholder="LEA-1234"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                Availability
              </label>
              <select
                value={riderAvail}
                onChange={(e) =>
                  setRiderAvail(
                    e.target.value as "AVAILABLE" | "BUSY" | "OFFLINE"
                  )
                }
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="AVAILABLE">Available</option>
                <option value="BUSY">Busy</option>
                <option value="OFFLINE">Offline</option>
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 font-semibold text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={riderActive}
                  onChange={(e) => setRiderActive(e.target.checked)}
                />
                Active Rider Account
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRiderModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={savingRider}>
              Save Rider
            </Button>
          </div>
        </form>
      </Modal>

      {/* RIDER PROFILE & DELIVERY HISTORY MODAL */}
      <Modal
        open={Boolean(profileRider)}
        onClose={() => setProfileRider(null)}
        title={profileRider ? `${profileRider.name} (${profileRider.riderCode})` : "Rider Profile"}
      >
        {profileRider && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1">
              <p>
                <span className="font-semibold">Phone:</span>{" "}
                {profileRider.phone}
              </p>
              <p>
                <span className="font-semibold">Vehicle:</span>{" "}
                {profileRider.vehicleType}{" "}
                {profileRider.vehicleReg ? `(${profileRider.vehicleReg})` : ""}
              </p>
              <p>
                <span className="font-semibold">Joined:</span>{" "}
                {new Date(profileRider.joinedAt).toLocaleDateString()}
              </p>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-zinc-900">
                Delivery History ({data.deliveries.filter((d) => d.rider?.id === profileRider.id).length})
              </p>
              <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-200 px-3">
                {data.deliveries.filter((d) => d.rider?.id === profileRider.id)
                  .length === 0 ? (
                  <p className="py-6 text-center text-zinc-500">
                    No deliveries assigned to this rider yet.
                  </p>
                ) : (
                  data.deliveries
                    .filter((d) => d.rider?.id === profileRider.id)
                    .map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between py-2"
                      >
                        <div>
                          <p className="font-semibold text-zinc-900">
                            {d.deliveryCode} · {d.customerName}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {new Date(d.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <Badge
                          variant={STATUS_BADGE_VARIANT[d.status] ?? "neutral"}
                        >
                          {formatStatusLabel(d.status)}
                        </Badge>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Delivery Storefront QR Modal */}
      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Online Delivery QR Code"
        description="Customers can scan this QR code to open your online delivery menu directly."
      >
        <div className="space-y-4">
          <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-[#f8f7f4] p-6">
            {deliveryQrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={deliveryQrDataUrl}
                alt="Online Delivery QR Code"
                className="h-52 w-52 rounded-xl border border-zinc-200 bg-white p-2 shadow-xs"
              />
            ) : (
              <div className="h-52 w-52 skeleton rounded-xl bg-zinc-200" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={`/delivery/${data.restaurantSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Delivery Link
            </a>
            <a
              href={deliveryQrDataUrl || "#"}
              download={`${data.restaurantSlug}-delivery-qr.png`}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download PNG
            </a>
          </div>
        </div>
      </Modal>
    </div>
  );
}
