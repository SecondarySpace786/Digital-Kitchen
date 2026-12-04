"use client";

import React, { useState } from "react";
import {
  CalendarCheck,
  Check,
  Copy,
  MessageCircle,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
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

  const refreshBookings = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/bookings", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { bookings: BookingRow[] };
        setBookings(data.bookings ?? []);
      }
    } finally {
      setRefreshing(false);
    }
  };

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
        toast({
          variant: "error",
          title: "Could not update booking",
        });
        return;
      }
      await refreshBookings();
      toast({
        variant: "success",
        title: `Booking marked ${status}`,
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const copyBookingLink = async () => {
    const url = `${window.location.origin}/book/${restaurantSlug}`;
    await navigator.clipboard.writeText(url);
    toast({
      variant: "success",
      title: "Public booking link copied!",
      description: url,
    });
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
          <p className="mt-1 text-sm text-zinc-600">
            Manage advance reservations and walk-in waitlist guests. Share{" "}
            <span className="font-mono font-semibold text-zinc-800">
              /book/{restaurantSlug}
            </span>{" "}
            with customers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void copyBookingLink()}
            leftIcon={<Copy className="h-3.5 w-3.5" />}
          >
            Copy Booking Link
          </Button>
          <Button
            size="sm"
            variant="outline"
            isLoading={refreshing}
            onClick={() => void refreshBookings()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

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
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-zinc-900">
                      {b.guestName}
                    </span>
                    <Badge
                      variant={b.type === "WAITLIST" ? "warning" : "neutral"}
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
                    >
                      {b.status}
                    </Badge>
                  </div>
                  <p className="flex items-center gap-2 text-zinc-600">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {b.partySize} guests
                    </span>
                    <span>·</span>
                    <span>{b.guestPhone}</span>
                  </p>
                  {b.reservedFor && (
                    <p className="font-semibold text-amber-800">
                      For: {new Date(b.reservedFor).toLocaleString()}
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
                <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-2.5">
                  {b.status === "WAITING" && b.type === "RESERVATION" && (
                    <Button
                      size="sm"
                      variant="outline"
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
                      disabled={updatingId === b.id}
                      onClick={() => void changeStatus(b.id, "READY")}
                    >
                      Table Ready
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={updatingId === b.id}
                    onClick={() => void changeStatus(b.id, "SEATED")}
                    leftIcon={<Check className="h-3.5 w-3.5" />}
                  >
                    Seated
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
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
    </div>
  );
}
