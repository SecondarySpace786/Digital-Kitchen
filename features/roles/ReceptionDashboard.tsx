"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { getReceptionDashboardData } from "@/services/role-dashboards.service";
import { PageHeader, Section, StatGrid, TaskCard, useStaffAction } from "./workspace";

type ReceptionData = Awaited<ReturnType<typeof getReceptionDashboardData>>;
type Booking = ReceptionData["bookings"][number];

const NEXT_STEP = {
  WAITING: { status: "CONFIRMED", label: "Confirm" },
  CONFIRMED: { status: "SEATED", label: "Check in" },
  READY: { status: "SEATED", label: "Seat guests" },
} as const;

export function ReceptionDashboard({ data }: { data: ReceptionData }) {
  const { run, busyKey, refresh } = useStaffAction(["TableBooking", "Table"]);
  const [tables, setTables] = useState<Record<string, string>>({});

  const card = (booking: Booking) => {
    const step = NEXT_STEP[booking.status as keyof typeof NEXT_STEP];
    const chosen = tables[booking.id] ?? booking.tableNumber ?? "";
    return (
      <TaskCard
        key={booking.id}
        title={`${booking.guestName} · party of ${booking.partySize}`}
        detail={[booking.time ?? "Walk-in", booking.status.toLowerCase(), booking.guestPhone, booking.notes]
          .filter(Boolean)
          .join(" · ")}
        since={booking.time ? undefined : booking.createdAt}
        lateAfter={20}
        urgency={booking.status === "WAITING" ? "waiting" : "ready"}
      >
        <select
          aria-label={`Table for ${booking.guestName}`}
          value={chosen}
          onChange={(event) => setTables({ ...tables, [booking.id]: event.target.value })}
          className="h-8 flex-1 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-900"
        >
          <option value="">No table</option>
          {booking.tableNumber && <option value={booking.tableNumber}>Table {booking.tableNumber}</option>}
          {data.freeTables
            .filter((t) => t.number !== booking.tableNumber)
            .map((t) => (
              <option key={t.number} value={t.number}>
                Table {t.number} ({t.capacity} seats)
              </option>
            ))}
        </select>
        <Button
          size="sm"
          variant="secondary"
          className="flex-1"
          isLoading={busyKey === booking.id}
          onClick={() =>
            void run(booking.id, {
              url: `/api/bookings/${booking.id}`,
              body: { status: step.status, tableNumber: chosen },
              done: `${booking.guestName} updated`,
            })
          }
        >
          {step.label}
        </Button>
      </TaskCard>
    );
  };

  const waitlist = data.bookings.filter((b) => b.type === "WAITLIST");
  const reservations = data.bookings.filter((b) => b.type === "RESERVATION");
  const allBookings = (
    <Link href="/dashboard/bookings" className="text-sm font-semibold text-amber-700 hover:underline">
      All bookings and walk-ins
    </Link>
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Reception Desk" description="Today's arrivals, the waitlist and free tables." onRefresh={refresh} />
      <StatGrid
        stats={[
          { label: "Today's reservations", value: reservations.length },
          { label: "On the waitlist", value: waitlist.length },
          { label: "Free tables", value: data.freeTables.length },
        ]}
      />
      <Section title="Waitlist" count={waitlist.length} empty="Nobody is waiting." action={allBookings}>
        {waitlist.map(card)}
      </Section>
      <Section title="Arriving today" count={reservations.length} empty="No more arrivals today.">
        {reservations.map(card)}
      </Section>
    </div>
  );
}
