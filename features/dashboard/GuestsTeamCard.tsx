import React from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { OverviewCard } from "@/features/dashboard/OverviewCard";
import { cn } from "@/lib/utils";
import type { DashboardOverviewData } from "@/types";

export function GuestsTeamCard({ live }: { live: DashboardOverviewData["live"] }) {
  const { average, count30d } = live.reviews;
  const rows = [
    {
      label: "Deliveries on the road",
      value: live.deliveries.active,
      detail: `${live.deliveries.deliveredToday} delivered today`,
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
    <OverviewCard title="Guests & Team">
      <Link
        href="/dashboard/reviews"
        className="flex items-center gap-3 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3"
      >
        <span className="motion-sequence flex shrink-0 gap-0.5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((star) => (
            <Star
              key={star}
              className={cn(
                "h-4 w-4",
                average !== null && star <= Math.round(average)
                  ? "fill-amber-400 text-amber-400"
                  : "text-zinc-300"
              )}
            />
          ))}
        </span>
        <span className="text-xs text-zinc-600">
          {average === null ? (
            "No reviews in the last 30 days"
          ) : (
            <>
              <strong className="text-zinc-900">
                <AnimatedCounter value={average.toFixed(1)} />
              </strong>{" "}
              from {count30d}{" "}
              {count30d === 1 ? "review" : "reviews"} in 30 days
            </>
          )}
        </span>
      </Link>
      <ul className="mt-2 divide-y divide-zinc-100">
        {rows.map((row) => (
          <li key={row.label}>
            <Link href={row.href} className="group flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-zinc-800">{row.label}</span>
                <span className="block text-[11px] text-zinc-500">{row.detail}</span>
              </span>
              <span className="text-lg font-bold text-zinc-900 group-hover:text-amber-700">
                <AnimatedCounter value={row.value} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </OverviewCard>
  );
}
