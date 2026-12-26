import React from "react";
import Link from "next/link";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { OverviewCard } from "@/features/dashboard/OverviewCard";
import { cn } from "@/lib/utils";
import type { DashboardOverviewData } from "@/types";

type Table = DashboardOverviewData["tablesPreview"][number];

const STATUS_META: Record<Table["status"], { label: string; tile: string }> = {
  AVAILABLE: {
    label: "Available",
    tile: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  OCCUPIED: {
    label: "Seated",
    tile: "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300",
  },
  RESERVED: {
    label: "Reserved",
    tile: "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300",
  },
  NEEDS_CLEANING: {
    label: "Needs reset",
    tile: "border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-zinc-700",
  },
};

export function FloorSnapshotCard({
  tables,
  className,
}: {
  tables: Table[];
  className?: string;
}) {
  const countOf = (status: Table["status"]) =>
    tables.filter((table) => table.status === status).length;
  const occupancy = tables.length
    ? Math.round((countOf("OCCUPIED") / tables.length) * 100)
    : 0;

  return (
    <OverviewCard
      className={className}
      title="Floor Right Now"
      description={
        tables.length ? `${occupancy}% of ${tables.length} tables seated` : "No tables yet"
      }
      link={{ href: "/dashboard/floor-map", label: "Floor Map" }}
    >
      {tables.length === 0 ? (
        <Link
          href="/dashboard/tables"
          className="block py-6 text-center text-xs font-semibold text-amber-700 hover:underline"
        >
          Add your first table
        </Link>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
            {(Object.keys(STATUS_META) as Table["status"][]).map((status) => (
              <div key={status} className="flex items-center justify-center gap-1.5">
                <dt className="text-zinc-500">{STATUS_META[status].label}</dt>
                <dd className="font-bold text-zinc-900">
                  <AnimatedCounter value={countOf(status)} />
                </dd>
              </div>
            ))}
          </dl>
          <AnimatedList as="ul" className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5">
            {tables.map((table) => {
              const meta = STATUS_META[table.status];
              const details = [
                `Table ${table.number}`,
                table.name,
                table.zone,
                meta.label,
                `${table.capacity} seats`,
                table.assignedWaiterName,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={table.id} data-state={table.status} className="min-w-0 rounded-xl">
                  <Link
                    href="/dashboard/floor-map"
                    title={details}
                    aria-label={details}
                    className={cn(
                      "flex h-12 flex-col items-center justify-center rounded-xl border px-1 transition-[translate,background-color,border-color,color] duration-500 hover:-translate-y-0.5 hover:shadow-sm",
                      meta.tile
                    )}
                  >
                    <span className="max-w-full truncate text-[13px] leading-none font-semibold">
                      {table.number}
                    </span>
                    <span className="mt-1 text-[10px] leading-none opacity-70">
                      {table.capacity} seats
                    </span>
                  </Link>
                </li>
              );
            })}
          </AnimatedList>
        </>
      )}
    </OverviewCard>
  );
}
