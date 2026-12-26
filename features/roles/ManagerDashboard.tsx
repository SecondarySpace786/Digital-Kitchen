"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { getManagerDashboardData } from "@/services/role-dashboards.service";
import { cn, formatCurrency } from "@/lib/utils";
import { PageHeader, linkButton, Section, StatGrid, TaskCard, useStaffAction } from "./workspace";

type ManagerData = Awaited<ReturnType<typeof getManagerDashboardData>>;

const open = (href: string, label: string) => (
  <Link href={href} className={cn(linkButton, "flex-1")}>
    {label}
  </Link>
);

export function ManagerDashboard({ data }: { data: ManagerData }) {
  const { run, busyKey, refresh } = useStaffAction(["Order", "ServiceRequest", "Table", "TableBooking", "Delivery", "StaffShift", "Payment"]);
  const { stats, approvals, ready, calls } = data;
  const exceptions = [
    stats.waitingGuests > 0 && {
      title: `${stats.waitingGuests} guest part${stats.waitingGuests === 1 ? "y" : "ies"} waiting`,
      href: "/dashboard/bookings",
      label: "Seat guests",
    },
    stats.unassignedDeliveries > 0 && {
      title: `${stats.unassignedDeliveries} delivery order(s) without a rider`,
      href: "/dashboard/delivery",
      label: "Assign riders",
    },
    stats.unassignedTables > 0 && {
      title: `${stats.unassignedTables} table(s) without a waiter`,
      href: "/dashboard/staff",
      label: "Assign tables",
    },
    stats.dirtyTables > 0 && {
      title: `${stats.dirtyTables} table(s) need cleaning`,
      href: "/dashboard/floor-map",
      label: "View floor",
    },
  ].filter((item) => !!item);
  const attention = approvals.length + ready.length + calls.length + exceptions.length;

  return (
    <div className="space-y-5">
      <PageHeader title="Manager Operations" description="Approvals, ready orders and anything on the floor that needs attention." onRefresh={refresh} />
      <StatGrid
        stats={[
          { label: "Active orders", value: stats.activeOrders },
          { label: "In the kitchen", value: stats.inKitchen },
          { label: "Tables occupied", value: `${stats.occupiedTables}/${stats.totalTables}` },
          { label: "Staff on shift", value: stats.staffOnShift },
          { label: "Active deliveries", value: stats.activeDeliveries },
          { label: "Sales today", value: formatCurrency(stats.todaySales, data.currency) },
        ]}
      />

      <Section title="Needs attention" count={attention} empty="Service is running smoothly.">
        {approvals.map((order) => (
          <TaskCard key={order.id} title={`${order.place}: approve order`} detail={order.summary} since={order.since} lateAfter={5}>
            <Button
              size="sm"
              variant="primary"
              className="flex-1"
              isLoading={busyKey === order.id}
              onClick={() =>
                void run(order.id, {
                  url: `/api/orders/${order.id}`,
                  body: { status: "APPROVED" },
                  done: "Sent to the kitchen",
                })
              }
            >
              Approve
            </Button>
          </TaskCard>
        ))}
        {ready.map((order) => (
          <TaskCard key={order.id} title={`${order.place}: ready, not served`} detail={order.summary} since={order.since} lateAfter={5} urgency="ready">
            {open("/dashboard/orders", "View order")}
          </TaskCard>
        ))}
        {calls.map((call) => (
          <TaskCard key={call.id} title={`Table ${call.tableNumber}: ${call.type.replaceAll("_", " ").toLowerCase()}`} detail={call.note} since={call.since} lateAfter={5}>
            {open("/dashboard/floor-map", "View floor")}
          </TaskCard>
        ))}
        {exceptions.map((item) => (
          <TaskCard key={item.title} title={item.title} urgency="calm">
            {open(item.href, item.label)}
          </TaskCard>
        ))}
      </Section>
    </div>
  );
}
