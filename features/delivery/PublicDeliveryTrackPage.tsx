"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Clock,
  HelpCircle,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { BilingualGuideModal } from "@/components/ui/BilingualGuideModal";
import { Button } from "@/components/ui/Button";
import { PUBLIC_DELIVERY_TRACK_GUIDE } from "@/config/system-guides";
import { cn, formatCurrency } from "@/lib/utils";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import type { getPublicDeliveryTracking } from "@/services/public-delivery.service";

interface ChatMessageItem {
  id: string;
  senderType: "CUSTOMER" | "RIDER";
  senderName: string;
  message: string;
  createdAt: string;
}

const QUICK_CHAT_MESSAGES = [
  "How many minutes away?",
  "Please call at the gate",
  "Please ring the doorbell",
];

type TrackingData = Awaited<ReturnType<typeof getPublicDeliveryTracking>>;

const TIMELINE_STEPS = [
  { key: "ORDER_PLACED", label: "Order Placed" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "PREPARING", label: "Preparing" },
  { key: "READY_FOR_PICKUP", label: "Ready for Pickup" },
  { key: "ASSIGNED", label: "Rider Assigned" },
  { key: "PICKED_UP", label: "Picked Up" },
  { key: "ON_THE_WAY", label: "On the Way" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

function resolveStepIndex(deliveryStatus: string, orderStatus: string): number {
  if (deliveryStatus === "DELIVERED") return 7;
  if (deliveryStatus === "ON_THE_WAY") return 6;
  if (deliveryStatus === "PICKED_UP") return 5;
  if (deliveryStatus === "ASSIGNED") return 4;
  if (deliveryStatus === "READY_FOR_PICKUP" || orderStatus === "READY") return 3;
  if (deliveryStatus === "PREPARING" || orderStatus === "PREPARING") return 2;
  if (orderStatus === "APPROVED") return 1;
  return 0;
}

export function PublicDeliveryTrackPage({
  initialData,
  orderId,
}: {
  initialData: TrackingData;
  orderId: string;
}) {
  const [data, setData] = useState<TrackingData>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [paymentBanner, setPaymentBanner] = useState<{
    kind: "success" | "cancelled";
    text: string;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") === "cancelled") {
      return {
        kind: "cancelled",
        text: "Online payment was cancelled. You can retry payment below.",
      };
    }
    return null;
  });
  const [retryingPayment, setRetryingPayment] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);

  const fetchChatMessages = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/public/delivery/track/${encodeURIComponent(orderId)}/chat?t=${Date.now()}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const body = (await res.json()) as { messages?: ChatMessageItem[] };
        if (Array.isArray(body.messages)) setChatMessages(body.messages);
      }
    } catch {
      // Ignore silent chat poll error
    }
  }, [orderId]);

  useEffect(() => {
    if (!chatOpen) return;
    let active = true;
    const load = () => {
      fetch(
        `/api/public/delivery/track/${encodeURIComponent(orderId)}/chat?t=${Date.now()}`,
        { cache: "no-store" }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { messages?: ChatMessageItem[] } | null) => {
          if (active && body && Array.isArray(body.messages)) {
            setChatMessages(body.messages);
          }
        })
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [chatOpen, orderId]);

  useEffect(() => {
    if (!chatOpen) return;
    chatScrollRef.current?.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [chatMessages, chatOpen]);

  const sendChatMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sendingChat) return;
    setSendingChat(true);
    try {
      const res = await fetch(
        `/api/public/delivery/track/${encodeURIComponent(orderId)}/chat`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
        }
      );
      if (res.ok) {
        setChatInput("");
        await fetchChatMessages();
      }
    } finally {
      setSendingChat(false);
    }
  };

  const refreshTracking = useCallback(
    async (silent = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) setRefreshing(true);
      try {
        const [res] = await Promise.all([
          fetch(
            `/api/public/delivery/track/${encodeURIComponent(orderId)}?t=${Date.now()}`,
            { cache: "no-store" }
          ),
          silent ? Promise.resolve() : new Promise((r) => setTimeout(r, 400)),
        ]);
        if (res.ok) {
          const fresh = (await res.json()) as TrackingData;
          setData(fresh);
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        inFlightRef.current = false;
        if (!silent) setRefreshing(false);
      }
    },
    [orderId]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void refreshTracking(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshTracking]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paymentParam = params.get("payment");
    const sessionId = params.get("session_id");

    if (paymentParam === "success" && sessionId) {
      fetch(
        `/api/payments/checkout?session_id=${encodeURIComponent(
          sessionId
        )}&orderId=${encodeURIComponent(orderId)}`,
        { cache: "no-store" }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((body: { status?: string } | null) => {
          if (body?.status === "SUCCEEDED") {
            setPaymentBanner({
              kind: "success",
              text: "Online payment confirmed! Your receipt has been emailed if provided.",
            });
            void refreshTracking(true);
          } else {
            setPaymentBanner({
              kind: "success",
              text: "Payment submitted — awaiting gateway confirmation.",
            });
          }
        })
        .catch(() => {});
    }
  }, [orderId, refreshTracking]);

  const handleRetryOnlinePayment = async () => {
    setRetryingPayment(true);
    try {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const body = await res.json();
      if (res.ok && body?.checkoutUrl) {
        window.location.href = body.checkoutUrl as string;
        return;
      }
      setPaymentBanner({
        kind: "cancelled",
        text: body?.error?.message ?? "Unable to start online payment.",
      });
    } catch {
      setPaymentBanner({
        kind: "cancelled",
        text: "Network error starting online payment.",
      });
    } finally {
      setRetryingPayment(false);
    }
  };

  const { restaurant, delivery } = data;
  const isCancelledOrFailed =
    delivery.deliveryStatus === "CANCELLED" ||
    delivery.deliveryStatus === "FAILED";
  const currentStepIdx = resolveStepIndex(
    delivery.deliveryStatus,
    delivery.orderStatus
  );

  return (
    <div className="min-h-screen bg-[#f8f7f4] px-4 py-8 text-zinc-900">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/delivery/${restaurant.slug}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {restaurant.name} Menu
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
              title="Page Guide (English / Roman Urdu)"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-600" />
              Guide
            </button>
            <Button
              size="sm"
              variant="outline"
            disabled={refreshing}
            onClick={() => void refreshTracking(false)}
            leftIcon={
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
            }
          >
            {refreshing ? "Refreshing..." : "Refresh Status"}
          </Button>
          </div>
        </div>

        {paymentBanner && (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium",
              paymentBanner.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            )}
          >
            <span>{paymentBanner.text}</span>
            {paymentBanner.kind === "cancelled" &&
              delivery.paymentStatus !== "SUCCEEDED" && (
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={retryingPayment}
                  onClick={() => void handleRetryOnlinePayment()}
                >
                  Retry Online Payment
                </Button>
              )}
          </div>
        )}

        {/* Status Header */}
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                Live Delivery Tracking · {restaurant.name}
              </p>
              <h1 className="mt-1 text-2xl font-extrabold text-zinc-900">
                {delivery.orderNumber} ({delivery.deliveryCode})
              </h1>
              <p className="mt-1 text-xs text-zinc-500">
                Placed on {new Date(delivery.createdAt).toLocaleString()}
              </p>
            </div>

            <Badge
              variant={
                isCancelledOrFailed
                  ? "danger"
                  : delivery.deliveryStatus === "DELIVERED"
                  ? "success"
                  : "warning"
              }
            >
              {delivery.deliveryStatus.replaceAll("_", " ")}
            </Badge>
          </div>

          {isCancelledOrFailed ? (
            <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
              <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
              <span>
                This delivery was marked{" "}
                <strong>{delivery.deliveryStatus}</strong>. Please contact{" "}
                {restaurant.phone ?? restaurant.name} for assistance.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5 pt-2">
              {TIMELINE_STEPS.map((step, idx) => {
                const done = idx <= currentStepIdx;
                const active = idx === currentStepIdx;
                return (
                  <div key={step.key} className="flex items-center gap-3 text-xs">
                    <div
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold",
                        done
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-zinc-200 bg-zinc-50 text-zinc-400"
                      )}
                    >
                      {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                    </div>
                    <span
                      className={cn(
                        "font-semibold",
                        active
                          ? "text-amber-700"
                          : done
                          ? "text-zinc-900"
                          : "text-zinc-400"
                      )}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {delivery.estimatedDeliveryAt && !isCancelledOrFailed && (
            <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
              <Clock className="h-4 w-4 text-amber-600" />
              <span>
                {delivery.actualDeliveryAt
                  ? `Delivered at ${new Date(
                      delivery.actualDeliveryAt
                    ).toLocaleTimeString()}`
                  : `Estimated Delivery: ~${delivery.estimatedMinutes} mins`}
              </span>
            </div>
          )}
        </div>

        {/* Assigned Rider Info */}
        {delivery.rider && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-2 text-xs">
            <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
              <Bike className="h-4 w-4 text-amber-600" />
              Assigned Delivery Rider
            </h2>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-zinc-900">
                  {delivery.rider.name}
                </p>
                <p className="text-zinc-500">
                  Vehicle: {delivery.rider.vehicleType}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`tel:${delivery.rider.phone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Call {delivery.rider.phone}
                </a>
                <a
                  href={buildWhatsAppShareUrl(
                    `Hi ${delivery.rider.name}, I'm tracking my order ${delivery.orderNumber} (${delivery.deliveryCode}) at ${restaurant.name}.`,
                    delivery.rider.phone
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => setChatOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-3 font-semibold text-amber-400 hover:bg-zinc-800 cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Live Chat
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Order & Address Summary */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-3 text-xs">
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
            <Truck className="h-4 w-4 text-amber-600" />
            Order Summary
          </h2>
          <p className="flex items-start gap-1.5 text-zinc-600">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
            <span>
              {delivery.customerName} ({delivery.customerPhone}) —{" "}
              {delivery.deliveryAddress}
            </span>
          </p>

          <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 px-3">
            {delivery.items.map((item) => (
              <div key={item.id} className="flex justify-between py-2">
                <span>
                  {item.quantity}× {item.name}
                </span>
                <span className="font-semibold">
                  {formatCurrency(
                    item.unitPrice * item.quantity,
                    restaurant.currency
                  )}
                </span>
              </div>
            ))}
            <div className="flex justify-between py-2 text-zinc-600">
              <span>Delivery Fee</span>
              <span>
                {formatCurrency(delivery.deliveryFee, restaurant.currency)}
              </span>
            </div>
            <div className="flex justify-between py-2.5 text-sm font-extrabold text-zinc-900">
              <span>Total</span>
              <span>
                {formatCurrency(delivery.totalAmount, restaurant.currency)}
              </span>
            </div>
          </div>
        </div>
      </div>
      {/* Two-Way Delivery Chat Modal */}
      {chatOpen && delivery.rider && (
        <div
          onClick={() => setChatOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-zinc-950/50 p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[78vh] sm:h-[520px] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-zinc-200 bg-[#f8f7f4] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3.5">
              <div>
                <p className="text-sm font-bold text-zinc-900">
                  Chat with {delivery.rider.name}
                </p>
                <p className="text-[11px] text-zinc-500">
                  {delivery.orderNumber} · {delivery.rider.vehicleType}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Close chat"
                className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              ref={chatScrollRef}
              className="flex-1 space-y-2.5 overflow-y-auto p-4 text-xs"
            >
              {chatMessages.length === 0 ? (
                <p className="py-10 text-center text-zinc-500">
                  No messages yet. Send a quick message to your rider below.
                </p>
              ) : (
                chatMessages.map((msg) => {
                  const isCustomer = msg.senderType === "CUSTOMER";
                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        "flex flex-col",
                        isCustomer ? "items-end" : "items-start"
                      )}
                    >
                      <div
                        className={cn(
                          "max-w-[82%] rounded-2xl px-3.5 py-2 shadow-2xs",
                          isCustomer
                            ? "rounded-br-sm bg-zinc-900 text-white"
                            : "rounded-bl-sm border border-amber-200 bg-white text-zinc-800"
                        )}
                      >
                        <p className="text-[10px] font-bold opacity-75">
                          {msg.senderName}
                        </p>
                        <p className="mt-0.5 leading-relaxed">{msg.message}</p>
                        <p className="mt-1 text-[9px] opacity-60">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex gap-1.5 overflow-x-auto border-t border-zinc-200 bg-white px-3 py-2">
              {QUICK_CHAT_MESSAGES.map((qm) => (
                <button
                  key={qm}
                  type="button"
                  onClick={() => void sendChatMessage(qm)}
                  className="shrink-0 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:border-amber-300 hover:bg-amber-50 cursor-pointer"
                >
                  {qm}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendChatMessage(chatInput);
              }}
              className="flex items-center gap-2 border-t border-zinc-200 bg-white p-3"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message to your rider..."
                className="h-10 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={sendingChat}
                aria-label="Send message"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      <BilingualGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        guide={PUBLIC_DELIVERY_TRACK_GUIDE}
      />
    </div>
  );
}
