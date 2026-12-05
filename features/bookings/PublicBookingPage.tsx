"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Phone,
  RefreshCw,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

interface PublicBookingData {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    address: string | null;
    phone: string | null;
  };
  waitlistCount: number;
  estimatedWaitMinutes: number;
  myBooking: {
    id: string;
    type: string;
    status: string;
    guestName: string;
    partySize: number;
    tableNumber: string | null;
    queuePosition: number | null;
    reservedFor: string | null;
    createdAt: string;
  } | null;
}

const SPECIAL_REQUEST_PRESETS = [
  "Window Seat",
  "Quiet Corner",
  "Outdoor / Patio",
  "High Chair (Kids)",
  "Birthday / Anniversary",
  "Wheelchair Accessible",
  "Near Power Outlet",
] as const;

export function PublicBookingPage({
  initialData,
}: {
  initialData: PublicBookingData;
}) {
  const { toast } = useToast();
  const [data, setData] = useState(initialData);
  const [mode, setMode] = useState<"RESERVATION" | "WAITLIST">("RESERVATION");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [partySize, setPartySize] = useState("2");
  const [reservedFor, setReservedFor] = useState("");
  const [notes, setNotes] = useState("");
  const [isCustomNote, setIsCustomNote] = useState(false);
  const [showPhoneInfo, setShowPhoneInfo] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [lookupPhone, setLookupPhone] = useState("");
  const [checking, setChecking] = useState(false);

  const refreshStatus = useCallback(
    async (phoneQuery?: string) => {
      setChecking(true);
      try {
        const qs = phoneQuery?.trim()
          ? `?phone=${encodeURIComponent(phoneQuery.trim())}`
          : "";
        const res = await fetch(
          `/api/public/r/${data.restaurant.slug}/bookings${qs}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const fresh = (await res.json()) as PublicBookingData;
          setData(fresh);
        }
      } finally {
        setChecking(false);
      }
    },
    [data.restaurant.slug]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void refreshStatus(lookupPhone || guestPhone);
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshStatus, lookupPhone, guestPhone]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = guestPhone.trim().replace(/[\s()-]/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(cleanPhone)) {
      const msg =
        "Include country code starting with + (e.g. +923001234567).";
      setPhoneError(msg);
      toast({
        variant: "error",
        title: "Country code required",
        description: msg,
      });
      return;
    }
    setPhoneError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/public/r/${data.restaurant.slug}/bookings`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: mode,
            guestName: guestName.trim(),
            guestPhone: cleanPhone,
            guestEmail: guestEmail.trim(),
            partySize: Number(partySize) || 2,
            reservedFor: mode === "RESERVATION" ? reservedFor : "",
            notes: notes.trim(),
          }),
        }
      );
      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not submit",
          description: payload?.error?.message ?? "Please check your details.",
        });
        return;
      }

      setLookupPhone(guestPhone.trim());
      await refreshStatus(guestPhone.trim());
      toast({
        variant: "success",
        title:
          mode === "WAITLIST"
            ? `Joined Waitlist (#${payload.queuePosition ?? 1})`
            : "Table Reservation Submitted!",
        description: "You can check your live status right below.",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to submit booking right now.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f7f4] px-4 py-8">
      <div className="mx-auto max-w-xl space-y-5">
        {/* Restaurant Header */}
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
                Table Booking &amp; Live Waitlist
              </p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900">
                {data.restaurant.name}
              </h1>
            </div>
            <Button
              size="sm"
              variant="outline"
              isLoading={checking}
              onClick={() => void refreshStatus(lookupPhone || guestPhone)}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh
            </Button>
          </div>
          {data.restaurant.description && (
            <p className="mt-1 text-xs text-zinc-600">
              {data.restaurant.description}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-500">
            {data.restaurant.address && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-amber-600" />
                {data.restaurant.address}
              </span>
            )}
            {data.restaurant.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-amber-600" />
                {data.restaurant.phone}
              </span>
            )}
          </div>

          {/* Live Waitlist Counter */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs">
            <span className="flex items-center gap-2 font-semibold text-amber-900">
              <Users className="h-4 w-4 text-amber-600" />
              Current Waitlist: {data.waitlistCount}{" "}
              {data.waitlistCount === 1 ? "party" : "parties"}
            </span>
            <span className="inline-flex items-center gap-1 font-bold text-amber-800">
              <Clock className="h-3.5 w-3.5" />
              Est. Wait:{" "}
              {data.estimatedWaitMinutes > 0
                ? `~${data.estimatedWaitMinutes} mins`
                : "No wait!"}
            </span>
          </div>
        </div>

        {/* Active Booking Status Banner */}
        {data.myBooking && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-bold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {data.myBooking.guestName} · {data.myBooking.partySize} Guests
              </p>
              <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                {data.myBooking.status}
              </span>
            </div>
            <p className="mt-1.5 text-emerald-800">
              {data.myBooking.status === "READY"
                ? `Your table${
                    data.myBooking.tableNumber
                      ? ` (${data.myBooking.tableNumber})`
                      : ""
                  } is READY! Please proceed to the host desk.`
                : data.myBooking.queuePosition
                ? `Waitlist Position: #${data.myBooking.queuePosition}`
                : data.myBooking.reservedFor
                ? `Reserved for ${new Date(
                    data.myBooking.reservedFor
                  ).toLocaleString()}`
                : "Booking active — staff will confirm shortly."}
            </p>
          </div>
        )}

        {/* Booking / Waitlist Form */}
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4"
        >
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-zinc-100 p-1">
            <button
              type="button"
              onClick={() => setMode("RESERVATION")}
              className={cn(
                "rounded-xl py-2 text-xs font-bold transition-colors cursor-pointer",
                mode === "RESERVATION"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600"
              )}
            >
              Reserve a Table
            </button>
            <button
              type="button"
              onClick={() => setMode("WAITLIST")}
              className={cn(
                "rounded-xl py-2 text-xs font-bold transition-colors cursor-pointer",
                mode === "WAITLIST"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600"
              )}
            >
              Join Live Waitlist
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Your full name"
              className="h-10 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
            />
            <div className="space-y-1.5">
              <div className="relative flex items-center">
                <input
                  type="tel"
                  required
                  value={guestPhone}
                  onChange={(e) => {
                    setGuestPhone(e.target.value);
                    if (phoneError) setPhoneError(null);
                  }}
                  placeholder="WhatsApp (+923001234567)"
                  className={cn(
                    "h-10 w-full rounded-xl border pl-3 pr-9 text-xs outline-none focus:border-amber-500",
                    phoneError ? "border-rose-400 bg-rose-50/40" : "border-zinc-200"
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowPhoneInfo((prev) => !prev)}
                  title="WhatsApp format guide"
                  aria-label="WhatsApp format guide"
                  aria-expanded={showPhoneInfo}
                  className="absolute right-2 inline-flex h-5 w-5 items-center justify-center rounded-full text-zinc-400 hover:bg-amber-50 hover:text-amber-600 transition-colors cursor-pointer"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              {phoneError && (
                <p className="text-[11px] font-medium text-rose-600">
                  {phoneError}
                </p>
              )}
              {showPhoneInfo && (
                <p className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900">
                  Add your country code starting with <strong>+</strong> (e.g.{" "}
                  <span className="font-mono">+923001234567</span>) so we can
                  notify you on WhatsApp when your table is ready.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="email"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
              placeholder="Email (optional)"
              className="h-10 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
            />
            <select
              value={partySize}
              onChange={(e) => setPartySize(e.target.value)}
              className="h-10 rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500"
            >
              {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                <option key={n} value={String(n)}>
                  {n} {n === 1 ? "Guest" : "Guests"}
                </option>
              ))}
            </select>
          </div>

          {mode === "RESERVATION" && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
                Date &amp; Time
              </label>
              <input
                type="datetime-local"
                required
                value={reservedFor}
                onChange={(e) => setReservedFor(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
            </div>
          )}

          {isCustomNote ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Write your custom special request..."
                className="h-10 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => {
                  setIsCustomNote(false);
                  if (
                    !SPECIAL_REQUEST_PRESETS.includes(
                      notes as (typeof SPECIAL_REQUEST_PRESETS)[number]
                    )
                  ) {
                    setNotes("");
                  }
                }}
                className="h-10 shrink-0 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                List
              </button>
            </div>
          ) : (
            <select
              value={
                SPECIAL_REQUEST_PRESETS.includes(
                  notes as (typeof SPECIAL_REQUEST_PRESETS)[number]
                )
                  ? notes
                  : ""
              }
              onChange={(e) => {
                const val = e.target.value;
                if (val === "__custom__") {
                  setIsCustomNote(true);
                  setNotes("");
                } else {
                  setNotes(val);
                }
              }}
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 outline-none focus:border-amber-500"
            >
              <option value="">Special requests (optional)...</option>
              {SPECIAL_REQUEST_PRESETS.map((req) => (
                <option key={req} value={req}>
                  {req}
                </option>
              ))}
              <option value="__custom__">+ Custom request...</option>
            </select>
          )}

          <Button
            type="submit"
            size="lg"
            variant="secondary"
            className="w-full"
            isLoading={submitting}
            leftIcon={<CalendarCheck className="h-4 w-4" />}
          >
            {mode === "WAITLIST" ? "Join Waitlist Now" : "Confirm Table Booking"}
          </Button>
        </form>

        {/* Check Existing Queue / Booking Status */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-zinc-800">
            Already booked or in waitlist? Check status
          </p>
          <div className="mt-2 flex gap-2">
            <input
              type="tel"
              value={lookupPhone}
              onChange={(e) => setLookupPhone(e.target.value)}
              placeholder="Enter phone number..."
              className="h-9 flex-1 rounded-xl border border-zinc-200 px-3 text-xs outline-none focus:border-amber-500"
            />
            <Button
              size="sm"
              variant="outline"
              isLoading={checking}
              onClick={() => void refreshStatus(lookupPhone)}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Check
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
