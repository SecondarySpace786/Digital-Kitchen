"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { AnimatedList } from "@/components/motion/AnimatedList";
import React, { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Award,
  Calendar,
  Eye,
  Gift,
  Mail,
  MessageCircle,
  Phone,
  Repeat,
  Search,
  Send,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useLiveData, useSyncedState } from "@/components/realtime/hooks";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { TOPICS } from "@/lib/realtime/topics";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { AttentionBadge } from "@/features/complaints/Attention";
import { customerCode } from "@/lib/cx/customer-code";
import { CustomerTimeline } from "./CustomerTimeline";
import { cn, formatCurrency } from "@/lib/utils";
import type { CustomerDirectoryRow } from "@/services/customer.service";

const EVENT_TEMPLATES = {
  REENGAGE: {
    label: "We Miss You (Inactive)",
    template:
      "Assalam-o-Alaikum {name}! We miss hosting you at our restaurant. Show this message on your next visit for a special 15% comeback treat (You have {points} loyalty pts!).",
  },
  BIRTHDAY: {
    label: "Birthday Celebration",
    template:
      "Happy Birthday {name}! Celebrate your special day with us and enjoy a complimentary dessert + priority table reservation!",
  },
  ANNIVERSARY: {
    label: "Anniversary Dinner",
    template:
      "Happy Anniversary {name}! Let us reserve your favorite table for a memorable dinner tonight with a special welcome treat.",
  },
  CUSTOM: {
    label: "Custom Event / Offer",
    template:
      "Hi {name}! You have {points} loyalty points waiting. Visit us this week for an exclusive chef's special!",
  },
} as const;

type EventKey = keyof typeof EVENT_TEMPLATES;

export function CustomersManager({
  currency,
  initialCustomers,
  pageSize = 6,
}: {
  currency: string;
  initialCustomers: CustomerDirectoryRow[];
  pageSize?: number;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const params = useSearchParams();
  const [filter, setFilter] = useSyncedState<
    "ALL" | "REPEAT" | "REWARD_READY" | "INACTIVE"
  >("ALL");
  const [inactiveDays, setInactiveDays] = useState(30);
  const [nowMs] = useState(() => Date.now());
  const [page, setPage] = useState(1);
  const linkedCustomer = params.get("customer");
  const [selectedCustomer, setSelectedCustomer] =
    useState<CustomerDirectoryRow | null>(() => initialCustomers.find((c) => c.id === linkedCustomer) ?? null);
  const [seenLink, setSeenLink] = useState(linkedCustomer);
  if (linkedCustomer !== seenLink) {
    setSeenLink(linkedCustomer);
    setSelectedCustomer(customers.find((c) => c.id === linkedCustomer) ?? null);
  }
  const [eventModalCustomer, setEventModalCustomer] =
    useState<CustomerDirectoryRow | null>(null);
  const [eventType, setEventType] = useState<EventKey>("REENGAGE");
  const [eventMessage, setEventMessage] = useState<string>(
    EVENT_TEMPLATES.REENGAGE.template
  );

  const openEventModal = (customer: CustomerDirectoryRow, defaultKey: EventKey) => {
    setEventModalCustomer(customer);
    setEventType(defaultKey);
    const name = customer.name || "Valued Guest";
    setEventMessage(
      EVENT_TEMPLATES[defaultKey].template
        .replaceAll("{name}", name)
        .replaceAll("{points}", String(customer.loyaltyPoints))
    );
  };

  const getInactiveDaysCount = (lastVisitIso: string) =>
    Math.max(0, Math.floor((nowMs - new Date(lastVisitIso).getTime()) / 86400000));

  const refreshCustomers = useLiveData(TOPICS.customers, async () => {
    const res = await fetch("/api/customers", { cache: "no-store" });
    if (res.ok) setCustomers((await res.json()).customers ?? []);
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === "REPEAT" && c.totalVisits < 2) return false;
      if (filter === "REWARD_READY" && c.loyaltyPoints < 50) return false;
      if (
        filter === "INACTIVE" &&
        Math.floor((nowMs - new Date(c.lastVisitAt).getTime()) / 86400000) <
          inactiveDays
      ) {
        return false;
      }
      if (!q) return true;
      return (
        customerCode(c.id).toLowerCase().includes(q) ||
        (c.name ?? "").toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q)
      );
    });
  }, [customers, search, filter, inactiveDays, nowMs]);

  const inactiveCount = customers.filter(
    (c) =>
      Math.floor((nowMs - new Date(c.lastVisitAt).getTime()) / 86400000) >=
      inactiveDays
  ).length;
  const repeatCount = customers.filter((c) => c.totalVisits >= 2).length;
  const totalVisitsSum = customers.reduce((s, c) => s + c.totalVisits, 0);
  const totalPointsSum = customers.reduce((s, c) => s + c.loyaltyPoints, 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight text-zinc-900">
            <UserCheck className="h-5 w-5 text-amber-600 shrink-0" />
            Customers &amp; Visit History
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Track guest details, repeat visit counts, loyalty points, and order
            spending.
          </p>
        </div>
        <RefreshButton onRefresh={refreshCustomers} className="ml-auto shrink-0" />
      </div>

      {/* KPI Summary */}
      <div className="motion-stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
            <Users className="h-3.5 w-3.5 text-amber-600" />
            Total Customers
          </p>
          <p className="mt-1 text-2xl font-bold text-zinc-900">
            <AnimatedCounter value={customers.length} />
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
            <Repeat className="h-3.5 w-3.5 text-emerald-600" />
            Repeat Visitors
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            <AnimatedCounter value={repeatCount} />
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
            <Calendar className="h-3.5 w-3.5 text-sky-600" />
            Total Visits
          </p>
          <p className="mt-1 text-2xl font-bold text-zinc-900">
            <AnimatedCounter value={totalVisitsSum} />
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
            <Award className="h-3.5 w-3.5 text-amber-600" />
            Active Points
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            <AnimatedCounter value={totalPointsSum} />
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, email, or phone..."
            className="h-9 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-xs placeholder:text-[11px] outline-none focus:border-amber-500"
          />
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              { key: "ALL", label: `All (${customers.length})` },
              { key: "REPEAT", label: `Repeat Visitors (${repeatCount})` },
              { key: "REWARD_READY", label: "50+ Loyalty Pts" },
              { key: "INACTIVE", label: `Dormant (${inactiveCount})` },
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
                "inline-flex h-8 items-center justify-center rounded-xl px-2 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer",
                filter === tab.key
                  ? "bg-zinc-900 text-white"
                  : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Inactive Threshold & Dormant Auto-Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-zinc-700">
              Dormant Threshold:
            </span>
            {[30, 60, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setInactiveDays(d);
                  setFilter("INACTIVE");
                  setPage(1);
                }}
                className={cn(
                  "rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer",
                  inactiveDays === d
                    ? "border-amber-600 bg-amber-50 text-amber-800"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                )}
              >
                {d}d
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={365}
              value={inactiveDays}
              onChange={(e) => setInactiveDays(Math.max(1, Number(e.target.value) || 30))}
              aria-label="Custom dormant days"
              className="h-7 w-16 rounded-lg border border-zinc-200 px-2 text-center text-[11px] font-semibold text-zinc-800"
            />
            <span className="text-[11px] text-zinc-500">days</span>
          </div>
          {inactiveCount > 0 && (
            <span className="text-[11px] font-semibold text-amber-700">
              {inactiveCount} dormant customer(s) ready for re-engagement
            </span>
          )}
        </div>
      </div>

      {/* Customer Directory */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center shadow-xs">
          <p className="text-sm font-semibold text-zinc-800">
            No customers found
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Customers appear automatically when guests enter their email during
            orders or feedback.
          </p>
        </div>
      ) : (
        <>
          <AnimatedList className="motion-stagger grid grid-cols-1 gap-3 md:grid-cols-2">
            {(pageSize > 0
              ? filtered.slice(
                  (Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize))) - 1) *
                    pageSize,
                  Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize))) *
                    pageSize
                )
              : filtered
            ).map((customer) => {
            const whatsappDigits = customer.phone
              ? customer.phone.replace(/\D/g, "")
              : "";
            return (
              <div
                key={customer.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-zinc-900">
                        {customer.name || "Guest Customer"}
                      </h3>
                      <span className="font-mono text-[10px] text-zinc-500">{customerCode(customer.id)}</span>
                      <AttentionBadge customerId={customer.id} />
                      <Badge
                        variant={
                          customer.totalVisits >= 2 ? "success" : "neutral"
                        }
                      >
                        {customer.totalVisits}{" "}
                        {customer.totalVisits === 1 ? "Visit" : "Visits"}
                      </Badge>
                      {customer.loyaltyPoints >= 50 && (
                        <Badge variant="warning">
                          <Sparkles className="h-3 w-3" />
                          Reward Ready
                        </Badge>
                      )}
                      {getInactiveDaysCount(customer.lastVisitAt) >= inactiveDays && (
                        <Badge variant="danger">
                          Dormant {getInactiveDaysCount(customer.lastVisitAt)}d
                        </Badge>
                      )}
                    </div>

                    {customer.email && (
                      <p className="flex items-center gap-1.5 truncate text-xs text-zinc-600">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        <span className="truncate">{customer.email}</span>
                      </p>
                    )}
                    {customer.phone && (
                      <p className="flex items-center gap-1.5 text-xs text-zinc-600">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        <span>{customer.phone}</span>
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-zinc-900">
                      {formatCurrency(customer.totalSpent, currency)}
                    </p>
                    <p className="text-[11px] font-semibold text-amber-700">
                      {customer.loyaltyPoints} pts
                    </p>
                    <p className="mt-0.5 text-[10px] text-zinc-400">
                      Last: <TimeAgo date={customer.lastVisitAt} />
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-xs">
                  <span className="text-zinc-500">
                    {customer.ordersCount} orders · {customer.reviewsCount}{" "}
                    reviews
                  </span>
                  <div className="flex items-center gap-2">
                    {whatsappDigits && (
                      <a
                        href={`https://wa.me/${whatsappDigits}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openEventModal(
                          customer,
                          getInactiveDaysCount(customer.lastVisitAt) >= inactiveDays
                            ? "REENGAGE"
                            : "BIRTHDAY"
                        )
                      }
                      leftIcon={<Gift className="h-3.5 w-3.5 text-amber-600" />}
                    >
                      Event
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedCustomer(customer)}
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                    >
                      History
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
          </AnimatedList>
          {pageSize > 0 && Math.ceil(filtered.length / pageSize) > 1 && (
            <div className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-xs shadow-xs">
              <span className="text-zinc-500">
                Page{" "}
                <strong>
                  {Math.min(page, Math.ceil(filtered.length / pageSize))}
                </strong>{" "}
                of <strong>{Math.ceil(filtered.length / pageSize)}</strong> (
                {filtered.length} customers)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= Math.ceil(filtered.length / pageSize)}
                  onClick={() =>
                    setPage((p) =>
                      Math.min(Math.ceil(filtered.length / pageSize), p + 1)
                    )
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Customer Visit & Order History Modal */}
      <Modal
        open={selectedCustomer !== null}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer?.name || "Customer Details"}
        description={
          selectedCustomer
            ? `${selectedCustomer.totalVisits} total visits · ${selectedCustomer.loyaltyPoints} loyalty pts`
            : undefined
        }
      >
        {selectedCustomer && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-center">
              <div>
                <p className="text-zinc-500">Visits</p>
                <p className="mt-0.5 text-base font-bold text-zinc-900">
                  {selectedCustomer.totalVisits}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Loyalty Pts</p>
                <p className="mt-0.5 text-base font-bold text-amber-700">
                  {selectedCustomer.loyaltyPoints}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Total Spent</p>
                <p className="mt-0.5 text-base font-bold text-emerald-700">
                  {formatCurrency(selectedCustomer.totalSpent, currency)}
                </p>
              </div>
            </div>

            <Link href={`/dashboard/loyalty?tab=members&member=${selectedCustomer.id}`} className="inline-flex min-h-9 items-center rounded-xl border border-zinc-300 px-3 font-semibold text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-900">
              Points, level and rewards
            </Link>

            <CustomerTimeline key={selectedCustomer.id} customerId={selectedCustomer.id} currency={currency} />

            <div>
              <h4 className="mb-2 font-bold uppercase tracking-wider text-zinc-500">
                Recent Orders ({selectedCustomer.recentOrders.length})
              </h4>
              {selectedCustomer.recentOrders.length === 0 ? (
                <p className="text-zinc-500">
                  No orders linked to this customer yet.
                </p>
              ) : (
                <div className="max-h-60 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">
                  {selectedCustomer.recentOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="flex items-center justify-between px-3 py-2.5"
                    >
                      <div>
                        <p className="font-mono font-bold text-zinc-900">
                          {ord.orderNumber}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          <TimeAgo date={ord.createdAt} />
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-zinc-900">
                          {formatCurrency(ord.totalAmount, currency)}
                        </p>
                        <span className="text-[10px] font-semibold text-zinc-500">
                          {ord.status.replaceAll("_", " ")}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Event-Specific & Re-Engagement Messaging Modal */}
      <Modal
        open={eventModalCustomer !== null}
        onClose={() => setEventModalCustomer(null)}
        title={`Send Event / Re-engagement Offer`}
        description={
          eventModalCustomer
            ? `Personalize message for ${eventModalCustomer.name || "Guest"}`
            : undefined
        }
      >
        {eventModalCustomer && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(EVENT_TEMPLATES) as EventKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setEventType(key);
                    const name = eventModalCustomer.name || "Valued Guest";
                    setEventMessage(
                      EVENT_TEMPLATES[key].template
                        .replaceAll("{name}", name)
                        .replaceAll(
                          "{points}",
                          String(eventModalCustomer.loyaltyPoints)
                        )
                    );
                  }}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-left text-[11px] font-semibold cursor-pointer",
                    eventType === key
                      ? "border-amber-600 bg-amber-50 text-amber-950"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                  )}
                >
                  {EVENT_TEMPLATES[key].label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase text-zinc-600">
                Personalized Message
              </label>
              <textarea
                rows={4}
                value={eventMessage}
                onChange={(e) => setEventMessage(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 p-3 text-xs text-zinc-900 outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {eventModalCustomer.email && (
                <a
                  href={`mailto:${encodeURIComponent(
                    eventModalCustomer.email
                  )}?subject=${encodeURIComponent(
                    EVENT_TEMPLATES[eventType].label
                  )}&body=${encodeURIComponent(eventMessage)}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Send Email
                </a>
              )}
              <a
                href={`https://wa.me/${
                  eventModalCustomer.phone
                    ? eventModalCustomer.phone.replace(/\D/g, "")
                    : ""
                }?text=${encodeURIComponent(eventMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Send className="h-3.5 w-3.5" />
                Send via WhatsApp
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
