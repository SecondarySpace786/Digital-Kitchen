import React from "react";
import { CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { OverviewCard } from "@/features/dashboard/OverviewCard";
import { safeTimeZone } from "@/lib/timezone";
import type { DashboardOverviewData } from "@/types";

export function ReservationsCard({
  bookings,
  timeZone,
  className,
}: {
  bookings: DashboardOverviewData["live"]["bookings"];
  timeZone: string;
  className?: string;
}) {
  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: safeTimeZone(timeZone),
    });

  return (
    <OverviewCard
      className={className}
      title="Reservations"
      description={`${bookings.today} today · ${bookings.waitlist} on waitlist`}
      icon={<CalendarClock className="h-4 w-4 text-amber-600" />}
      link={{ href: "/dashboard/bookings", label: "Bookings" }}
    >
      {bookings.upcoming.length === 0 ? (
        <div className="py-6 text-center">
          <p className="text-sm font-semibold text-zinc-800">No upcoming arrivals</p>
          <p className="mt-1 text-xs text-zinc-500">Online and phone bookings for today show here.</p>
        </div>
      ) : (
        <AnimatedList as="ul" className="motion-stagger space-y-2.5">
          {bookings.upcoming.map((booking) => (
            <li key={booking.id} data-state={booking.status} className="flex items-start gap-3 rounded-lg">
              <span className="w-16 shrink-0 text-xs font-bold text-zinc-900">
                {formatTime(booking.reservedFor)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-zinc-800">
                  {booking.guestName}
                </span>
                <span className="block text-[11px] text-zinc-500">
                  Party of {booking.partySize}
                  {booking.tableNumber ? ` · Table ${booking.tableNumber}` : " · No table yet"}
                </span>
                <Badge variant="neutral" className="mt-1 text-[10px]">
                  {booking.status}
                </Badge>
              </span>
            </li>
          ))}
        </AnimatedList>
      )}
    </OverviewCard>
  );
}
