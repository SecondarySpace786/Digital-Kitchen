"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bike,
  CheckCircle2,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
  Truck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency } from "@/lib/utils";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import type { getRiderPortalData } from "@/services/rider-portal.service";

type RiderPortalData = Awaited<ReturnType<typeof getRiderPortalData>>;
type RiderDeliveryRow = RiderPortalData["deliveries"][number];

export function RiderPortalPage({
  initialData,
  riderCode,
}: {
  initialData: RiderPortalData;
  riderCode: string;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<RiderPortalData>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [chatDeliveryId, setChatDeliveryId] = useState<string | null>(null);
  const [replyInput, setReplyInput] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [podDelivery, setPodDelivery] = useState<RiderPortalDelivery | null>(
    null
  );
  const [podRecipient, setPodRecipient] = useState("");
  const [podNote, setPodNote] = useState("");
  const inFlightRef = useRef(false);

  const refreshPortal = useCallback(
    async (silent = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) setRefreshing(true);
      try {
        const [res] = await Promise.all([
          fetch(
            `/api/public/rider/${encodeURIComponent(riderCode)}?t=${Date.now()}`,
            { cache: "no-store" }
          ),
          silent ? Promise.resolve() : new Promise((r) => setTimeout(r, 400)),
        ]);
        if (res.ok) {
          const fresh = (await res.json()) as RiderPortalData;
          setData(fresh);
          if (!silent) toast({ variant: "success", title: "Deliveries refreshed" });
        }
      } catch {
        if (!silent) toast({ variant: "error", title: "Could not refresh" });
      } finally {
        inFlightRef.current = false;
        if (!silent) setRefreshing(false);
      }
    },
    [riderCode, toast]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void refreshPortal(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshPortal]);

  const updateStatus = async (
    deliveryId: string,
    status: "PICKED_UP" | "ON_THE_WAY" | "DELIVERED" | "FAILED",
    pod?: { podRecipient?: string; podNote?: string }
  ) => {
    setUpdatingId(deliveryId);
    try {
      const res = await fetch(
        `/api/public/rider/${encodeURIComponent(riderCode)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deliveryId,
            status,
            ...(pod?.podRecipient ? { podRecipient: pod.podRecipient } : {}),
            ...(pod?.podNote ? { podNote: pod.podNote } : {}),
          }),
        }
      );
      if (res.ok) {
        await refreshPortal(true);
        toast({
          variant: "success",
          title: `Marked ${status.replaceAll("_", " ")}`,
        });
      } else {
        toast({ variant: "error", title: "Could not update status" });
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDeliveryId || !replyInput.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const res = await fetch(
        `/api/public/rider/${encodeURIComponent(riderCode)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deliveryId: chatDeliveryId,
            message: replyInput.trim(),
          }),
        }
      );
      if (res.ok) {
        setReplyInput("");
        await refreshPortal(true);
      } else {
        toast({ variant: "error", title: "Could not send reply" });
      }
    } finally {
      setSendingReply(false);
    }
  };

  const activeDeliveries = data.deliveries.filter(
    (d) => !["DELIVERED", "CANCELLED", "FAILED"].includes(d.status)
  );
  const completedDeliveries = data.deliveries.filter((d) =>
    ["DELIVERED", "CANCELLED", "FAILED"].includes(d.status)
  );
  const chatDelivery: RiderDeliveryRow | null =
    data.deliveries.find((d) => d.id === chatDeliveryId) ?? null;

  return (
    <div className="min-h-screen bg-[#f8f7f4] px-4 py-6 text-zinc-900">
      <div className="mx-auto max-w-xl space-y-5">
        {/* Rider Header */}
        <div className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-zinc-900 text-amber-400">
                <Bike className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                  {data.restaurant.name} · Rider Portal
                </p>
                <h1 className="text-lg font-extrabold text-zinc-900">
                  {data.rider.name}{" "}
                  <span className="font-mono text-xs text-zinc-500">
                    ({data.rider.riderCode})
                  </span>
                </h1>
              </div>
            </div>

            <Button
              size="sm"
              variant="outline"
              disabled={refreshing}
              onClick={() => void refreshPortal(false)}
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

        {/* Active Assigned Deliveries */}
        <div className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            Active Assigned Deliveries ({activeDeliveries.length})
          </h2>

          {activeDeliveries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-xs text-zinc-500">
              No active deliveries assigned to you right now.
            </div>
          ) : (
            activeDeliveries.map((d) => (
              <div
                key={d.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-extrabold text-zinc-900">
                      {d.deliveryCode} ({d.orderNumber})
                    </p>
                    <p className="font-semibold text-zinc-800">
                      {d.customerName}
                    </p>
                  </div>
                  <Badge variant="warning">{d.status.replaceAll("_", " ")}</Badge>
                </div>

                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    d.deliveryAddress
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-1.5 rounded-xl bg-zinc-50 p-2.5 text-zinc-700 hover:bg-amber-50 hover:text-amber-800"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
                  <span>{d.deliveryAddress} (Open Map)</span>
                </a>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2">
                  <span>
                    {d.items.map((i) => `${i.quantity}× ${i.nameSnapshot}`).join(", ")}
                  </span>
                  <span className="font-extrabold text-zinc-900">
                    {formatCurrency(
                      d.orderAmount + d.deliveryFee,
                      data.restaurant.currency
                    )}{" "}
                    ({d.paymentMethod})
                  </span>
                </div>

                {/* Contact & Live Chat Buttons */}
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`tel:${d.customerPhone.replace(/[^\d+]/g, "")}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 font-semibold text-emerald-800"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    Call Customer
                  </a>
                  <a
                    href={buildWhatsAppShareUrl(
                      `Hi ${d.customerName}, I'm ${data.rider.name} delivering your order ${d.orderNumber} from ${data.restaurant.name}.`,
                      d.customerPhone
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-600 px-3 font-semibold text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => setChatDeliveryId(d.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-3 font-semibold text-amber-400 cursor-pointer"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Live Chat ({d.messages.length})
                  </button>
                </div>

                {/* Rider Status Controls */}
                <div className="flex flex-wrap gap-2 border-t border-zinc-100 pt-2.5">
                  {d.status === "ASSIGNED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={updatingId === d.id}
                      onClick={() => void updateStatus(d.id, "PICKED_UP")}
                    >
                      Mark Picked Up
                    </Button>
                  )}
                  {(d.status === "ASSIGNED" || d.status === "PICKED_UP") && (
                    <Button
                      size="sm"
                      variant="secondary"
                      isLoading={updatingId === d.id}
                      onClick={() => void updateStatus(d.id, "ON_THE_WAY")}
                      leftIcon={<Truck className="h-3.5 w-3.5" />}
                    >
                      On the Way
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    isLoading={updatingId === d.id}
                    onClick={() => {
                      setPodDelivery(d);
                      setPodRecipient(d.customerName);
                      setPodNote("Handed to customer");
                    }}
                    leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                  >
                    Mark Delivered
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Completed History */}
        {completedDeliveries.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Recent Completed ({completedDeliveries.length})
            </h2>
            <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white px-4 text-xs">
              {completedDeliveries.slice(0, 8).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between py-2.5"
                >
                  <div>
                    <p className="font-semibold text-zinc-900">
                      {d.deliveryCode} · {d.customerName}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {d.deliveryAddress}
                    </p>
                  </div>
                  <Badge variant={d.status === "DELIVERED" ? "success" : "danger"}>
                    {d.status}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Rider <-> Customer Chat Modal */}
      {chatDelivery && (
        <div
          onClick={() => setChatDeliveryId(null)}
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-zinc-950/50 p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[78vh] sm:h-[500px] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-zinc-200 bg-[#f8f7f4] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3.5">
              <div>
                <p className="text-sm font-bold text-zinc-900">
                  Chat with {chatDelivery.customerName}
                </p>
                <p className="text-[11px] text-zinc-500">
                  {chatDelivery.deliveryCode} · {chatDelivery.customerPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChatDeliveryId(null)}
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-4 text-xs">
              {chatDelivery.messages.length === 0 ? (
                <p className="py-10 text-center text-zinc-500">
                  No messages yet.
                </p>
              ) : (
                chatDelivery.messages.map((m) => {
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
                          "max-w-[82%] rounded-2xl px-3.5 py-2",
                          isRider
                            ? "rounded-br-sm bg-zinc-900 text-white"
                            : "rounded-bl-sm border border-amber-200 bg-white text-zinc-800"
                        )}
                      >
                        <p className="text-[10px] font-bold opacity-75">
                          {m.senderName}
                        </p>
                        <p className="mt-0.5">{m.message}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={sendReply}
              className="flex items-center gap-2 border-t border-zinc-200 bg-white p-3"
            >
              <input
                type="text"
                value={replyInput}
                onChange={(e) => setReplyInput(e.target.value)}
                placeholder="Reply to customer..."
                className="h-10 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={sendingReply}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Proof of Delivery (POD) Modal */}
      {podDelivery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-zinc-900">
                  Proof of Delivery (POD)
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Order #{podDelivery.orderNumber} · {podDelivery.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPodDelivery(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-zinc-700">
                  Received By (Signature / Name)
                </label>
                <input
                  type="text"
                  value={podRecipient}
                  onChange={(e) => setPodRecipient(e.target.value)}
                  placeholder="Customer name or recipient"
                  className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-zinc-700">
                  Delivery Confirmation Note
                </label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {[
                    "Handed to customer",
                    "Left at front door",
                    "Received by guard/reception",
                    "Cash collected",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPodNote(preset)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer",
                        podNote === preset
                          ? "border-amber-500 bg-amber-50 text-amber-800"
                          : "border-zinc-200 text-zinc-600"
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={podNote}
                  onChange={(e) => setPodNote(e.target.value)}
                  placeholder="Optional delivery note..."
                  className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPodDelivery(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="primary"
                isLoading={updatingId === podDelivery.id}
                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                onClick={async () => {
                  const target = podDelivery;
                  await updateStatus(target.id, "DELIVERED", {
                    podRecipient: podRecipient.trim(),
                    podNote: podNote.trim(),
                  });
                  setPodDelivery(null);
                }}
              >
                Confirm Delivery
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
