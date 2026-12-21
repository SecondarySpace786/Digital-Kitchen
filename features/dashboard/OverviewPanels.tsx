"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bike,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Circle,
  ClipboardList,
  Hourglass,
  Star,
  Utensils,
} from "lucide-react";
import { Panel } from "@/components/ui/Panel";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn, formatCurrency } from "@/lib/utils";
import type { DashboardOverviewData } from "@/types";

type Live = DashboardOverviewData["live"];
type TableStatus = DashboardOverviewData["tablesPreview"][number]["status"];

export const TABLE_STATUS_META: Record<
  TableStatus,
  { label: string; swatch: string; tile: string }
> = {
  AVAILABLE: {
    label: "Available",
    swatch: "bg-status-available",
    tile: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  OCCUPIED: {
    label: "Seated",
    swatch: "bg-status-occupied",
    tile: "border-orange-200 bg-orange-50 text-orange-800",
  },
  RESERVED: {
    label: "Reserved",
    swatch: "bg-status-reserved",
    tile: "border-violet-200 bg-violet-50 text-violet-800",
  },
  NEEDS_CLEANING: {
    label: "Needs reset",
    swatch: "bg-status-cleaning",
    tile: "border-zinc-300 bg-zinc-100 text-zinc-600",
  },
};

const PIPELINE: Array<{
  key: keyof Live["ordersByStatus"];
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "PENDING_APPROVAL", label: "Awaiting approval", icon: Hourglass },
  { key: "APPROVED", label: "Approved", icon: CheckCircle2 },
  { key: "PREPARING", label: "In the kitchen", icon: ChefHat },
  { key: "READY", label: "Ready to serve", icon: Utensils },
];

const ORDER_TYPE_LABEL = { DINE_IN: "Dine-in", DELIVERY: "Delivery", TAKEAWAY: "Takeaway" } as const;

function minutesSince(iso: string, now: number) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
}

function waitTone(minutes: number) {
  if (minutes >= 25) return "text-rose-700 bg-rose-50";
  if (minutes >= 15) return "text-orange-700 bg-orange-50";
  return "text-zinc-600 bg-zinc-100";
}

/** Order flow by stage plus the oldest open tickets, so the floor sees what is waiting longest. */
export function ServicePipelinePanel({
  live,
  currency,
  now,
  className,
}: {
  live: Live;
  currency: string;
  now: number;
  className?: string;
}) {
  const total = PIPELINE.reduce((sum, stage) => sum + live.ordersByStatus[stage.key], 0);
  return (
    <Panel
      className={className}
      title="Service pipeline"
      description={total === 0 ? "No open orders" : `${total} open, oldest first`}
      icon={<ClipboardList className="h-4 w-4" />}
      actions={
        <Link
          href="/dashboard/orders"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
        >
          All orders <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
      flush
    >
      <ol className="grid grid-cols-4 border-y border-zinc-100">
        {PIPELINE.map((stage, index) => {
          const count = live.ordersByStatus[stage.key];
          const urgent = stage.key === "PENDING_APPROVAL" && count > 0;
          return (
            <li
              key={stage.key}
              className={cn(
                "relative px-3 py-3 sm:px-4",
                index > 0 && "border-l border-zinc-100",
                urgent && "bg-amber-50"
              )}
            >
              <stage.icon
                className={cn("h-4 w-4", urgent ? "text-amber-700" : "text-zinc-400")}
              />
              <p
                className={cn(
                  "mt-2 text-2xl leading-none font-semibold tabular",
                  count === 0 ? "text-zinc-300" : "text-zinc-900"
                )}
              >
                {count}
              </p>
              <p className="mt-1 truncate text-[11px] text-zinc-500">{stage.label}</p>
            </li>
          );
        })}
      </ol>
      {live.activeOrders.length === 0 ? (
        <EmptyState
          compact
          title="The pass is clear"
          description="New QR, delivery and takeaway orders appear here the moment they arrive."
        />
      ) : (
        <ul className="divide-y divide-zinc-100">
          {live.activeOrders.map((order) => {
            const waited = minutesSince(order.createdAt, now);
            return (
              <li key={order.id}>
                <Link
                  href="/dashboard/orders"
                  className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-zinc-50"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-xs font-semibold text-zinc-700">
                    {order.tableNumber ? `T${order.tableNumber}` : order.orderType === "DELIVERY" ? <Bike className="h-4 w-4" /> : "TA"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-semibold text-zinc-900">
                        #{order.orderNumber}
                      </span>
                      {order.priority !== "NORMAL" && (
                        <span className="rounded bg-rose-50 px-1.5 py-px text-[10px] font-semibold text-rose-700">
                          {order.priority === "RUSH" ? "Rush" : "High"}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-zinc-500">
                      {ORDER_TYPE_LABEL[order.orderType]} · {order.itemsCount} item
                      {order.itemsCount === 1 ? "" : "s"}
                      {order.guestName ? ` · ${order.guestName}` : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-[13px] font-semibold text-zinc-900 tabular">
                      {formatCurrency(order.totalAmount, currency)}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 inline-block rounded px-1.5 py-px text-[11px] font-medium tabular",
                        waitTone(waited)
                      )}
                    >
                      {waited}m
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** Status mix as one segmented bar plus a tile per table. */
export function FloorSnapshotPanel({
  tables,
  counts,
  totalTables,
  className,
}: {
  tables: DashboardOverviewData["tablesPreview"];
  counts: Live["tableStatusCounts"];
  totalTables: number;
  className?: string;
}) {
  const statuses = Object.keys(TABLE_STATUS_META) as TableStatus[];
  const occupancy = totalTables === 0 ? 0 : Math.round((counts.OCCUPIED / totalTables) * 100);

  return (
    <Panel
      className={className}
      title="Floor right now"
      description={totalTables === 0 ? "No tables yet" : `${occupancy}% of ${totalTables} tables seated`}
      actions={
        <Link
          href="/dashboard/floor-map"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
        >
          Floor map <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      {totalTables === 0 ? (
        <EmptyState
          compact
          title="Add your first table"
          description="Tables power QR ordering and the live floor map."
          action={
            <Link href="/dashboard/tables" className="text-xs font-semibold text-amber-700 hover:underline">
              Set up tables
            </Link>
          }
        />
      ) : (
        <>
          <div
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
            role="img"
            aria-label={statuses.map((s) => `${TABLE_STATUS_META[s].label} ${counts[s]}`).join(", ")}
          >
            {statuses.map((status) =>
              counts[status] > 0 ? (
                <span
                  key={status}
                  className={cn("h-full first:rounded-l-full last:rounded-r-full", TABLE_STATUS_META[status].swatch)}
                  style={{ flexGrow: counts[status] }}
                />
              ) : null
            )}
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
            {statuses.map((status) => (
              <div key={status} className="flex items-center gap-2 text-xs">
                <span className={cn("h-2 w-2 rounded-full", TABLE_STATUS_META[status].swatch)} />
                <dt className="text-zinc-500">{TABLE_STATUS_META[status].label}</dt>
                <dd className="ml-auto font-semibold text-zinc-900 tabular sm:ml-0">{counts[status]}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5">
            {tables.map((table) => (
              <li key={table.id}>
                <Link
                  href="/dashboard/floor-map"
                  title={`Table ${table.number} · ${TABLE_STATUS_META[table.status].label} · ${table.capacity} seats${table.assignedWaiterName ? ` · ${table.assignedWaiterName}` : ""}`}
                  className={cn(
                    "flex h-12 flex-col items-center justify-center rounded-xl border text-center transition-transform hover:-translate-y-0.5",
                    TABLE_STATUS_META[table.status].tile
                  )}
                >
                  <span className="text-[13px] leading-none font-semibold">{table.number}</span>
                  <span className="mt-1 text-[10px] leading-none opacity-70">{table.capacity} seats</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

export function ReservationsPanel({
  bookings,
  now,
  className,
}: {
  bookings: Live["bookings"];
  now: number;
  className?: string;
}) {
  return (
    <Panel
      className={className}
      title="Reservations"
      description={`${bookings.today} today · ${bookings.waitlist} on waitlist`}
      icon={<CalendarClock className="h-4 w-4" />}
      actions={
        <Link
          href="/dashboard/bookings"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
        >
          Bookings <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      {bookings.upcoming.length === 0 ? (
        <EmptyState compact title="No upcoming arrivals" description="Online and phone bookings for today show here." />
      ) : (
        <ul className="space-y-2">
          {bookings.upcoming.map((booking) => {
            const at = booking.reservedFor ? new Date(booking.reservedFor) : null;
            const inMinutes = at ? Math.round((at.getTime() - now) / 60000) : null;
            return (
              <li key={booking.id} className="flex items-center gap-3">
                <span className="w-14 shrink-0 text-[13px] font-semibold text-zinc-900 tabular" suppressHydrationWarning>
                  {at ? at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-zinc-800">{booking.guestName}</span>
                  <span className="block text-[11px] text-zinc-500">
                    Party of {booking.partySize}
                    {booking.tableNumber ? ` · Table ${booking.tableNumber}` : " · No table yet"}
                  </span>
                </span>
                {inMinutes !== null && inMinutes <= 30 && (
                  <span className="shrink-0 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700" suppressHydrationWarning>
                    {inMinutes <= 0 ? "Due" : `${inMinutes}m`}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function TopDishesPanel({
  dishes,
  currency,
}: {
  dishes: DashboardOverviewData["analytics"]["topDishes"];
  currency: string;
}) {
  const max = Math.max(1, ...dishes.map((d) => d.quantity));
  return (
    <Panel title="Best sellers" description="Last 7 days, by portions sold">
      {dishes.length === 0 ? (
        <EmptyState compact title="No sales yet" description="Your top dishes rank here once orders come in." />
      ) : (
        <ol className="space-y-3">
          {dishes.map((dish, index) => (
            <li key={dish.name}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="w-4 shrink-0 text-xs text-zinc-400 tabular">{index + 1}</span>
                  <span className="truncate font-medium text-zinc-800">{dish.name}</span>
                </span>
                <span className="shrink-0 text-xs text-zinc-500 tabular">
                  <span className="font-semibold text-zinc-900">{dish.quantity}</span> sold ·{" "}
                  {formatCurrency(dish.revenue, currency)}
                </span>
              </div>
              <div className="mt-1.5 ml-6 h-1.5 rounded-full bg-zinc-100">
                <div
                  className="h-full rounded-full bg-amber-400 transition-[width] duration-700"
                  style={{ width: `${(dish.quantity / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

export function GuestPulsePanel({ live }: { live: Live }) {
  const rating = live.reviews.average;
  const rows = [
    {
      label: "Deliveries on the road",
      value: live.deliveries.active,
      detail:
        live.deliveries.avgMinutes !== null
          ? `${live.deliveries.deliveredToday} delivered today · avg ${live.deliveries.avgMinutes}m`
          : `${live.deliveries.deliveredToday} delivered today`,
      href: "/dashboard/delivery",
    },
    {
      label: "Guests in CRM",
      value: live.customers.total,
      detail: `${live.customers.newToday} new today`,
      href: "/dashboard/customers",
    },
    {
      label: "Team on shift",
      value: live.staffOnShift,
      detail: "Clocked in right now",
      href: "/dashboard/staff",
    },
  ];
  return (
    <Panel title="Guests & team">
      <div className="flex items-center gap-3 rounded-xl bg-zinc-50 p-3">
        <div className="flex items-center gap-0.5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              className={cn(
                "h-4 w-4",
                rating !== null && n <= Math.round(rating)
                  ? "fill-amber-400 text-amber-400"
                  : "text-zinc-300"
              )}
            />
          ))}
        </div>
        <p className="text-[13px] text-zinc-600">
          {rating !== null ? (
            <>
              <span className="font-semibold text-zinc-900 tabular">{rating.toFixed(1)}</span> from{" "}
              {live.reviews.count30d} reviews in 30 days
            </>
          ) : (
            "No reviews in the last 30 days"
          )}
        </p>
      </div>
      <ul className="mt-3 divide-y divide-zinc-100">
        {rows.map((row) => (
          <li key={row.label}>
            <Link href={row.href} className="group flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-[13px] text-zinc-800">{row.label}</span>
                <span className="block truncate text-[11px] text-zinc-500">{row.detail}</span>
              </span>
              <span className="text-lg font-semibold text-zinc-900 tabular group-hover:text-amber-700">
                {row.value}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function SetupChecklist({
  steps,
}: {
  steps: Array<{ label: string; done: boolean; href: string }>;
}) {
  const doneCount = steps.filter((s) => s.done).length;
  return (
    <Panel
      title="Finish setting up"
      description={`${doneCount} of ${steps.length} done`}
    >
      <div className="mb-3 h-1.5 rounded-full bg-zinc-100">
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width] duration-700"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>
      <ul className="space-y-0.5">
        {steps.map((step) => (
          <li key={step.label}>
            <Link
              href={step.href}
              className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-zinc-50"
            >
              {step.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-zinc-300" />
              )}
              <span className={cn("text-[13px]", step.done ? "text-zinc-500 line-through decoration-zinc-300" : "text-zinc-800")}>
                {step.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
