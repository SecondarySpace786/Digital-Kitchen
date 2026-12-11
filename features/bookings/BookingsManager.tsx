"use client";

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

const emptySubscribe = () => () => {};
import QRCode from "qrcode";
import {
  CalendarCheck,
  Check,
  Download,
  ExternalLink,
  MessageCircle,
  Printer,
  QrCode,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatRelativeTime } from "@/lib/utils";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";

export interface BookingRow {
  id: string;
  type: "RESERVATION" | "WAITLIST";
  status: "WAITING" | "CONFIRMED" | "READY" | "SEATED" | "CANCELLED";
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  partySize: number;
  reservedFor: string | null;
  notes: string | null;
  tableNumber: string | null;
  createdAt: string;
}

export function BookingsManager({
  restaurantSlug,
  restaurantName,
  initialBookings,
}: {
  restaurantSlug: string;
  restaurantName: string;
  initialBookings: BookingRow[];
}) {
  const { toast } = useToast();
  const [bookings, setBookings] = useState(initialBookings);
  const [filter, setFilter] = useState<"ACTIVE" | "ALL">("ACTIVE");
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const bookingUrl = `/book/${restaurantSlug}`;

  const refreshBookings = useCallback(
    async (isManual = false) => {
      if (inFlightRef.current) {
        return;
      }
      if (
        !isManual &&
        typeof navigator !== "undefined" &&
        navigator.onLine === false
      ) {
        return;
      }

      inFlightRef.current = true;
      if (isMountedRef.current) {
        setRefreshing(true);
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch("/api/bookings", {
          cache: "no-store",
          signal: controller.signal,
        });

        const contentType = res.headers.get("content-type") ?? "";
        const isJson = contentType.includes("application/json");
        const data = isJson
          ? ((await res.json().catch(() => null)) as {
              bookings?: BookingRow[];
              error?: { message?: string };
            } | null)
          : null;

        if (!res.ok) {
          const errMsg =
            data?.error?.message ??
            (res.status === 401
              ? "Session expired. Please sign in again."
              : `Unable to sync bookings (HTTP ${res.status}).`);
          if (isMountedRef.current) {
            setSyncWarning(errMsg);
          }
          if (isManual) {
            toast({
              variant: "error",
              title: "Could not refresh bookings",
              description: errMsg,
            });
          }
          return;
        }

        if (!data || !Array.isArray(data.bookings)) {
          const invalidMsg = "Received an invalid response from bookings API.";
          if (isMountedRef.current) {
            setSyncWarning(invalidMsg);
          }
          if (isManual) {
            toast({
              variant: "error",
              title: "Invalid server response",
              description: invalidMsg,
            });
          }
          return;
        }

        if (isMountedRef.current) {
          setBookings(data.bookings);
          setSyncWarning(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const netMsg =
          "Temporary connection issue while syncing bookings. Retrying automatically.";
        if (isMountedRef.current) {
          setSyncWarning(netMsg);
        }
        if (isManual) {
          toast({
            variant: "error",
            title: "Network error",
            description: "Could not reach /api/bookings. Please try again.",
          });
        }
      } finally {
        inFlightRef.current = false;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        if (isMountedRef.current) {
          setRefreshing(false);
        }
      }
    },
    [toast]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void refreshBookings(false);
    }, 5000);
    return () => {
      clearInterval(timer);
      abortControllerRef.current?.abort();
    };
  }, [refreshBookings]);

  useEffect(() => {
    if (!qrOpen || typeof window === "undefined") return;
    let active = true;
    QRCode.toDataURL(`${window.location.origin}/book/${restaurantSlug}`, {
      width: 512,
      margin: 2,
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [qrOpen, restaurantSlug]);

  const changeStatus = async (
    id: string,
    status: BookingRow["status"],
    tableNumber?: string
  ) => {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, tableNumber }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        toast({
          variant: "error",
          title: "Could not update booking",
          description:
            errData?.error?.message ?? "Please try again in a moment.",
        });
        return;
      }
      await refreshBookings(false);
      toast({
        variant: "success",
        title: `Booking marked ${status}`,
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to update booking status right now.",
      });
    } finally {
      if (isMountedRef.current) {
        setUpdatingId(null);
      }
    }
  };

  const visible = bookings.filter((b) =>
    filter === "ACTIVE"
      ? b.status !== "SEATED" && b.status !== "CANCELLED"
      : true
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-zinc-900">
            <CalendarCheck className="h-5 w-5 text-amber-600" />
            Table Bookings &amp; Live Waitlist
          </h1>
          <p className="mt-1 text-xs text-zinc-600">
          Manage advance reservations and walk-in waitlist guests. Share{" "}
            <span className="font-mono font-semibold text-zinc-800">
              /book/{restaurantSlug}
            </span>{" "}
            with customers.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center shrink-0">
          <a
            href={bookingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-zinc-800 whitespace-nowrap transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            Open Link
          </a>
          <Button
            size="sm"
            variant="outline"
            className="h-9 justify-center px-2.5 sm:px-3.5 text-[11px] sm:text-xs whitespace-nowrap"
            onClick={() => setQrOpen(true)}
            leftIcon={<QrCode className="h-3.5 w-3.5 shrink-0" />}
          >
            QR Code
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 justify-center px-2.5 sm:px-3.5 text-[11px] sm:text-xs whitespace-nowrap"
            isLoading={refreshing}
            onClick={() => void refreshBookings(true)}
            leftIcon={<RefreshCw className="h-3.5 w-3.5 shrink-0" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {syncWarning && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
          <span>{syncWarning}</span>
          <button
            type="button"
            onClick={() => void refreshBookings(true)}
            className="shrink-0 font-semibold text-amber-800 underline hover:text-amber-950 cursor-pointer"
          >
            Retry now
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {(["ACTIVE", "ALL"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                "rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer",
                filter === tab
                  ? "bg-zinc-900 text-white"
                  : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
              )}
            >
              {tab === "ACTIVE" ? "Active Queue & Upcoming" : "All History"}
            </button>
          ))}
        </div>
        {/* <span className="text-[11px] font-medium text-zinc-500">
          Auto-refreshes every 5s
        </span> */}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center shadow-xs">
          <p className="text-sm font-semibold text-zinc-800">
            No active bookings or waitlist guests
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Share /book/{restaurantSlug} on Instagram or Google Maps so guests
            can reserve tables online.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visible.map((b) => (
            <div
              key={b.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-zinc-900 mr-1">
                      {b.guestName}
                    </span>
                    <Badge
                      variant={b.type === "WAITLIST" ? "warning" : "neutral"}
                      className="text-[10px] px-2 py-0.5 leading-none"
                    >
                      {b.type}
                    </Badge>
                    <Badge
                      variant={
                        b.status === "READY"
                          ? "success"
                          : b.status === "CANCELLED"
                          ? "danger"
                          : "neutral"
                      }
                      className="text-[10px] px-2 py-0.5 leading-none"
                    >
                      {b.status}
                    </Badge>
                  </div>
                  <p className="flex flex-wrap items-center gap-2 text-zinc-600">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {b.partySize} guests
                    </span>
                    <span>·</span>
                    <span>{b.guestPhone}</span>
                    {b.tableNumber && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-amber-700">
                          Table {b.tableNumber}
                        </span>
                      </>
                    )}
                  </p>
                  {b.reservedFor && (
                    <p className="font-semibold text-amber-800">
                      For:{" "}
                      {isClient
                        ? new Date(b.reservedFor).toLocaleString("en-US", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : new Date(b.reservedFor).toLocaleString("en-US", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "UTC",
                          })}
                    </p>
                  )}
                  {b.notes && <p className="text-zinc-500">Note: {b.notes}</p>}
                  <p className="text-[10px] text-zinc-400">
                    Requested {formatRelativeTime(b.createdAt)}
                  </p>
                </div>

                <a
                  href={buildWhatsAppShareUrl(
                    `Hi ${b.guestName}, your table is READY at ${restaurantName}! Please head to the host desk.`,
                    b.guestPhone
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              </div>

              {b.status !== "SEATED" && b.status !== "CANCELLED" && (
                <div className="grid grid-cols-2 gap-2 border-t border-zinc-100 pt-2.5 sm:flex sm:flex-wrap sm:items-center">
                  {b.status === "WAITING" && b.type === "RESERVATION" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 justify-center text-xs"
                      disabled={updatingId === b.id}
                      onClick={() => void changeStatus(b.id, "CONFIRMED")}
                    >
                      Confirm
                    </Button>
                  )}
                  {b.status !== "READY" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8 justify-center text-xs"
                      disabled={updatingId === b.id}
                      onClick={() => void changeStatus(b.id, "READY")}
                    >
                      Table Ready
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    className="h-8 justify-center text-xs"
                    disabled={updatingId === b.id}
                    onClick={() => void changeStatus(b.id, "SEATED")}
                    leftIcon={<Check className="h-3.5 w-3.5" />}
                  >
                    Seated
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 justify-center border-rose-200 bg-rose-50/70 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    disabled={updatingId === b.id}
                    onClick={() => void changeStatus(b.id, "CANCELLED")}
                    leftIcon={<X className="h-3.5 w-3.5 text-rose-600" />}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Public Booking & Waitlist QR Code Modal */}
      <Modal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title="Table Booking & Waitlist QR"
        description={`Guests can scan to reserve a table or join the live waitlist at ${restaurantName}.`}
      >
        <div className="space-y-4">
          <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-[#f8f7f4] p-6">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`Booking QR for ${restaurantName}`}
                className="h-52 w-52 rounded-xl border border-zinc-200 bg-white p-2 shadow-xs"
              />
            ) : (
              <div className="h-52 w-52 animate-pulse rounded-xl bg-zinc-200" />
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <a
              href={bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Link
            </a>
            <Button
              size="sm"
              variant="outline"
              disabled={!qrDataUrl}
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => {
                const a = document.createElement("a");
                a.href = qrDataUrl;
                a.download = `${restaurantSlug}-booking-qr.png`;
                a.click();
              }}
            >
              PNG
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!qrDataUrl}
              leftIcon={<Printer className="h-3.5 w-3.5" />}
              onClick={() => {
                const fullBookingUrl = `${window.location.origin}${bookingUrl}`;
                const win = window.open("", "_blank", "width=460,height=640");
                if (!win) return;
                win.document.write(`
                  <!doctype html>
                  <html><head><title>${restaurantName} Booking QR</title>
                  <style>body{font-family:Poppins,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8f7f4}.card{background:#fff;border:2px solid #18181b;border-radius:20px;padding:30px;text-align:center;width:320px}img{width:210px;height:210px;margin:12px 0}</style>
                  </head><body><div class="card"><h2>${restaurantName}</h2><p>Scan to Book a Table or Join Waitlist</p><img src="${qrDataUrl}" /><p style="font-size:12px;color:#71717a">${fullBookingUrl}</p></div><script>window.onload=()=>window.print()</script></body></html>
                `);
                win.document.close();
              }}
            >
              Print
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
