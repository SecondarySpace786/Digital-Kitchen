"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { CountryCode } from "libphonenumber-js";
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  MapPin,
  Phone,
  QrCode,
  RefreshCw,
  Star,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { BilingualGuideModal } from "@/components/ui/BilingualGuideModal";
import { Button } from "@/components/ui/Button";
import { PUBLIC_BOOKING_GUIDE } from "@/config/system-guides";
import {
  InternationalPhoneInput,
  normalizePhoneToE164,
} from "@/components/ui/InternationalPhoneInput";
import { useToast } from "@/components/ui/ToastProvider";
import {
  formatRestaurantTimings,
  isRestaurantOpenNow,
} from "@/lib/restaurant-hours";
import { cn } from "@/lib/utils";

interface PublicBookingData {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    address: string | null;
    phone: string | null;
    openingTime?: string | null;
    closingTime?: string | null;
    openingDays?: string | null;
    publicReviewsEnabled?: boolean;
  };
  tables?: Array<{
    number: string;
    zone: string;
    capacity: number;
    status: string;
  }>;
  rules?: {
    reservationSlotMinutes: number;
    onlineBookingEnabled: boolean;
    waitlistEnabled: boolean;
    maxBookingPartySize: number;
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
    tableQrToken?: string | null;
    tableMenuUrl?: string | null;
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
  const [showBookingQrModal, setShowBookingQrModal] = useState(false);
  const [mode, setMode] = useState<"RESERVATION" | "WAITLIST">("RESERVATION");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>("PK");
  const [guestEmail, setGuestEmail] = useState("");
  const [partySize, setPartySize] = useState("2");
  const [tableNumber, setTableNumber] = useState("");
  const [reservedFor, setReservedFor] = useState("");
  const [notes, setNotes] = useState("");
  const [isCustomNote, setIsCustomNote] = useState(false);
  const [showPhoneInfo, setShowPhoneInfo] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupCountry, setLookupCountry] = useState<CountryCode>("PK");
  const [checking, setChecking] = useState(false);

  const maxPartySize = data.rules?.maxBookingPartySize ?? 12;
  const onlineBookingEnabled = data.rules?.onlineBookingEnabled ?? true;
  const waitlistEnabled = data.rules?.waitlistEnabled ?? true;
  const guestSizeOptions = useMemo(() => {
    const base = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 16, 20, 25, 30].filter(
      (n) => n <= maxPartySize
    );
    return base.length > 0 ? base : [1, 2];
  }, [maxPartySize]);

  const requestedGuests = Number(partySize) || 2;

  const eligibleTables = useMemo(
    () => (data.tables ?? []).filter((t) => t.capacity >= requestedGuests),
    [data.tables, requestedGuests]
  );

  // Derived selection: automatically clears if the chosen table is no longer eligible.
  const effectiveTableNumber = useMemo(
    () =>
      tableNumber && eligibleTables.some((t) => t.number === tableNumber)
        ? tableNumber
        : "",
    [eligibleTables, tableNumber]
  );

  const phoneQueryRef = useRef("");
  const hasMountedFilterRef = useRef(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    phoneQueryRef.current = lookupPhone || guestPhone;
  }, [lookupPhone, guestPhone]);

  const refreshStatus = useCallback(
    async (
      phoneQuery?: string,
      opts?: { partySize?: number; reservedFor?: string }
    ) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setChecking(true);
      try {
        const params = new URLSearchParams();
        if (phoneQuery?.trim()) params.set("phone", phoneQuery.trim());
        if (opts?.partySize && opts.partySize >= 1) {
          params.set("partySize", String(opts.partySize));
        }
        if (opts?.reservedFor?.trim()) {
          params.set("reservedFor", opts.reservedFor.trim());
        }
        const qs = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(
          `/api/public/r/${data.restaurant.slug}/bookings${qs}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const fresh = (await res.json()) as PublicBookingData;
          setData(fresh);
        }
      } catch {
        // Ignore transient network errors during background refresh
      } finally {
        inFlightRef.current = false;
        setChecking(false);
      }
    },
    [data.restaurant.slug]
  );

  // Refresh available tables only when guest count, reservation date/time, or mode actually changes (skipping initial mount and phone typing).
  useEffect(() => {
    if (!hasMountedFilterRef.current) {
      hasMountedFilterRef.current = true;
      return;
    }
    let active = true;
    const params = new URLSearchParams();
    const phoneQuery = phoneQueryRef.current;
    if (phoneQuery?.trim()) params.set("phone", phoneQuery.trim());
    params.set("partySize", String(requestedGuests));
    if (mode === "RESERVATION" && reservedFor.trim()) {
      params.set("reservedFor", reservedFor.trim());
    }
    fetch(`/api/public/r/${data.restaurant.slug}/bookings?${params.toString()}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((fresh: PublicBookingData | null) => {
        if (active && fresh) {
          setData(fresh);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data.restaurant.slug, requestedGuests, reservedFor, mode]);

  // Background status poll every 15s (only while tab is visible).
  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void refreshStatus(phoneQueryRef.current, {
        partySize: requestedGuests,
        reservedFor: mode === "RESERVATION" ? reservedFor : undefined,
      });
    }, 15000);
    return () => clearInterval(timer);
  }, [refreshStatus, requestedGuests, mode, reservedFor]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizePhoneToE164(guestPhone, phoneCountry);
    if (!normalizedPhone) {
      const msg =
        "Please enter a valid WhatsApp number for the selected country (e.g. 0340 1234567).";
      setPhoneError(msg);
      toast({
        variant: "error",
        title: "Invalid phone number",
        description: msg,
      });
      return;
    }
    setPhoneError(null);
    setTableError(null);

    if (eligibleTables.length === 0) {
      const msg = `No available tables can accommodate ${requestedGuests} guests.${
        mode === "RESERVATION" && reservedFor
          ? " Please select a different date or time."
          : ""
      }`;
      setTableError(msg);
      toast({
        variant: "error",
        title: "No suitable table available",
        description: msg,
      });
      return;
    }

    const selectedTable = eligibleTables.find(
      (t) => t.number === effectiveTableNumber
    );
    if (effectiveTableNumber && !selectedTable) {
      const rawMatch = (data.tables ?? []).find(
        (t) => t.number === effectiveTableNumber
      );
      const msg = rawMatch
        ? `This table has only ${rawMatch.capacity} seats. Please select a table with at least ${requestedGuests} seats.`
        : "Selected table is not available for this date and time.";
      setTableError(msg);
      toast({
        variant: "error",
        title: "Invalid table selection",
        description: msg,
      });
      return;
    }

    if (selectedTable && selectedTable.capacity < requestedGuests) {
      const msg = `This table has only ${selectedTable.capacity} seats. Please select a table with at least ${requestedGuests} seats.`;
      setTableError(msg);
      toast({
        variant: "error",
        title: "Insufficient table capacity",
        description: msg,
      });
      return;
    }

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
            guestPhone: normalizedPhone,
            guestEmail: guestEmail.trim(),
            partySize: Number(partySize) || 2,
            tableNumber: effectiveTableNumber || "",
            reservedFor: mode === "RESERVATION" ? reservedFor : "",
            notes: notes.trim(),
          }),
        }
      );
      const payload = await res.json();
      if (!res.ok) {
        const errMsg = payload?.error?.message ?? "Please check your details.";
        if (
          payload?.error?.code === "CAPACITY_EXCEEDED" ||
          payload?.error?.code === "CONFLICT" ||
          /table|seat/i.test(errMsg)
        ) {
          setTableError(errMsg);
        }
        toast({
          variant: "error",
          title: "Could not submit",
          description: errMsg,
        });
        return;
      }

      setLookupPhone(normalizedPhone);
      setLookupCountry(phoneCountry);
      await refreshStatus(normalizedPhone, {
        partySize: requestedGuests,
        reservedFor: mode === "RESERVATION" ? reservedFor : undefined,
      });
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
              {data.restaurant.publicReviewsEnabled !== false && (
                <Link
                  href={`/reviews/${data.restaurant.slug}?from=booking`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
                >
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  Reviews
                </Link>
              )}
              <Button
                size="sm"
                variant="outline"
                isLoading={checking}
                onClick={() =>
                  void refreshStatus(lookupPhone || guestPhone, {
                    partySize: requestedGuests,
                    reservedFor: mode === "RESERVATION" ? reservedFor : undefined,
                  })
                }
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Refresh
              </Button>
            </div>
          </div>
          {data.restaurant.description && (
            <p className="mt-1 text-xs text-zinc-600">
              {data.restaurant.description}
            </p>
          )}
          {(data.restaurant.address || data.restaurant.phone) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-500">
              {data.restaurant.address && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    data.restaurant.address
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-amber-50 hover:text-amber-700 hover:underline transition-colors"
                  title="Open address in Google Maps"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>{data.restaurant.address}</span>
                </a>
              )}
              {data.restaurant.phone && (
                <a
                  href={`tel:${data.restaurant.phone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-amber-50 hover:text-amber-700 hover:underline transition-colors"
                  title="Call restaurant"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>{data.restaurant.phone}</span>
                </a>
              )}
            </div>
          )}

          {(() => {
            const timingsLabel = formatRestaurantTimings(data.restaurant);
            const openNow = isRestaurantOpenNow(
              data.restaurant.openingTime,
              data.restaurant.closingTime
            );
            if (!timingsLabel) return null;
            return (
              <div className="mt-2 flex items-center gap-2 text-xs text-zinc-600">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span className="truncate">{timingsLabel}</span>
                </span>
                {openNow !== null && (
                  <span
                    className={cn(
                      "shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                      openNow
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-700"
                    )}
                  >
                    {openNow ? "Open Now" : "Closed"}
                  </span>
                )}
              </div>
            );
          })()}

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
                ? `Your table${data.myBooking.tableNumber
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
            {(data.myBooking.tableNumber || data.myBooking.tableMenuUrl) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-emerald-200/80 pt-3">
                {data.myBooking.tableNumber && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-900 border border-emerald-200">
                    Assigned Table: {data.myBooking.tableNumber}
                  </span>
                )}
                {data.myBooking.tableMenuUrl && (
                  <>
                    <Link
                      href={data.myBooking.tableMenuUrl}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                      Pre-Order Menu
                    </Link>
                    <button
                      type="button"
                      onClick={() => setShowBookingQrModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      View Table QR
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {showBookingQrModal && data.myBooking?.tableMenuUrl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-6 shadow-2xl text-center">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-zinc-900">
                  Table {data.myBooking.tableNumber ?? ""} QR & Pre-Order
                </h3>
                <button
                  type="button"
                  onClick={() => setShowBookingQrModal(false)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-zinc-500 mb-4">
                Scan this QR code when you arrive or tap below to browse the menu and pre-order for your table.
              </p>
              <div className="mx-auto inline-flex rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                    typeof window !== "undefined"
                      ? `${window.location.origin}${data.myBooking.tableMenuUrl}`
                      : data.myBooking.tableMenuUrl
                  )}`}
                  alt="Assigned Table QR Code"
                  className="h-48 w-48 rounded-lg"
                />
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <Link
                  href={data.myBooking.tableMenuUrl}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition-colors"
                >
                  <UtensilsCrossed className="h-4 w-4" />
                  Open Pre-Order Menu
                </Link>
              </div>
            </div>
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
              disabled={!onlineBookingEnabled}
              onClick={() => setMode("RESERVATION")}
              className={cn(
                "rounded-xl py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
                mode === "RESERVATION"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600"
              )}
            >
              Reserve a Table{!onlineBookingEnabled ? " (Paused)" : ""}
            </button>
            <button
              type="button"
              disabled={!waitlistEnabled}
              onClick={() => setMode("WAITLIST")}
              className={cn(
                "rounded-xl py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
                mode === "WAITLIST"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600"
              )}
            >
              Join Live Waitlist{!waitlistEnabled ? " (Paused)" : ""}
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
              <InternationalPhoneInput
                value={guestPhone}
                onChange={(nextVal) => {
                  setGuestPhone(nextVal);
                  if (phoneError) setPhoneError(null);
                }}
                country={phoneCountry}
                onCountryChange={setPhoneCountry}
                defaultCountry="PK"
                placeholder="0340 1234567"
                required
                hasError={Boolean(phoneError)}
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setShowPhoneInfo((prev) => !prev)}
                    title="WhatsApp number guide"
                    aria-label="WhatsApp number guide"
                    aria-expanded={showPhoneInfo}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-zinc-400 hover:bg-amber-50 hover:text-amber-600 transition-colors cursor-pointer"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                }
              />
              {phoneError && (
                <p className="text-[11px] font-medium text-rose-600">
                  {phoneError}
                </p>
              )}
              {showPhoneInfo && (
                <p className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900">
                  Select your country flag and enter your local number (e.g.{" "}
                  <span className="font-mono">0340 1234567</span> for Pakistan)
                  so we can notify you on WhatsApp when your table is ready.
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
              onChange={(e) => {
                setPartySize(e.target.value);
                if (tableError) setTableError(null);
              }}
              className="h-10 rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500"
            >
              {[...guestSizeOptions].map((n) => (
                <option key={n} value={String(n)}>
                  {n} {n === 1 ? "Guest" : "Guests"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-600">
              Choose Table No
            </label>
            <select
              value={effectiveTableNumber}
              required
              disabled={eligibleTables.length === 0}
              onChange={(e) => {
                setTableNumber(e.target.value);
                if (tableError) setTableError(null);
              }}
              className={cn(
                "h-10 w-full rounded-xl border bg-white px-3 text-xs text-zinc-900 outline-none focus:border-amber-500 disabled:bg-zinc-50 disabled:text-zinc-400",
                tableError || eligibleTables.length === 0
                  ? "border-rose-400"
                  : "border-zinc-200"
              )}
            >
              {eligibleTables.length === 0 ? (
                <option value="">
                  No available tables for {requestedGuests} guests
                </option>
              ) : (
                <>
                  <option value="">
                    Select an available table ({eligibleTables.length} suitable)
                  </option>
                  {eligibleTables.map((t) => (
                    <option key={t.number} value={t.number}>
                      Table {t.number} · {t.zone} ({t.capacity} seats)
                      {t.status === "AVAILABLE" ? " — Available" : ""}
                    </option>
                  ))}
                </>
              )}
            </select>
            {(tableError || eligibleTables.length === 0) && (
              <p className="mt-1 text-[11px] font-medium text-rose-600">
                {tableError ??
                  `No available tables can accommodate ${requestedGuests} guests.${
                    mode === "RESERVATION" && reservedFor
                      ? " Please select a different date or time."
                      : ""
                  }`}
              </p>
            )}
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
                onChange={(e) => {
                  setReservedFor(e.target.value);
                  if (tableError) setTableError(null);
                }}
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
            <div className="flex-1 min-w-0">
              <InternationalPhoneInput
                value={lookupPhone}
                onChange={setLookupPhone}
                country={lookupCountry}
                onCountryChange={setLookupCountry}
                defaultCountry="PK"
                placeholder="0340 1234567"
                heightClass="h-9"
              />
            </div>
            <Button
              size="sm"
              variant="outline"
              isLoading={checking}
              onClick={() => {
                const normalized =
                  normalizePhoneToE164(lookupPhone, lookupCountry) ??
                  lookupPhone;
                void refreshStatus(normalized, {
                  partySize: requestedGuests,
                  reservedFor: mode === "RESERVATION" ? reservedFor : undefined,
                });
              }}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Check
            </Button>
          </div>
        </div>
      </div>

      <BilingualGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        guide={PUBLIC_BOOKING_GUIDE}
      />
    </div>
  );
}
