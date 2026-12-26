"use client";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { getWaiterDashboardData } from "@/services/role-dashboards.service";
import { PageHeader, linkButton, Section, StatGrid, TaskCard, useStaffAction } from "./workspace";

type WaiterData = Awaited<ReturnType<typeof getWaiterDashboardData>>;

const TABLE_BADGES = {
  AVAILABLE: "success",
  OCCUPIED: "warning",
  RESERVED: "info",
  NEEDS_CLEANING: "neutral",
} as const;

export function WaiterDashboard({ data }: { data: WaiterData }) {
  const { run, busyKey, refresh } = useStaffAction(["Table", "Order", "ServiceRequest"]);
  const { calls, ready, pending, tables } = data;

  return (
    <div className="space-y-5">
      <PageHeader title="My Service" description="Guest calls, orders ready to serve and your tables." onRefresh={refresh} />
      <StatGrid
        stats={[
          { label: "My tables", value: tables.length },
          { label: "Guests calling", value: calls.length },
          { label: "Ready to serve", value: ready.length },
          { label: "In progress", value: pending.length },
        ]}
      />

      <Section title="Needs you now" count={calls.length + ready.length} empty="No calls and nothing waiting at the pass.">
        {ready.map((order) => (
          <TaskCard
            key={order.id}
            title={`${order.place}: food ready`}
            detail={order.summary}
            since={order.since}
            lateAfter={5}
            urgency="ready"
          >
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              isLoading={busyKey === order.id}
              onClick={() =>
                void run(order.id, {
                  url: `/api/orders/${order.id}`,
                  body: { status: "SERVED" },
                  done: `${order.place} served`,
                })
              }
            >
              Mark served
            </Button>
          </TaskCard>
        ))}
        {calls.map((call) => {
          const accepted = call.status === "ACKNOWLEDGED";
          return (
            <TaskCard
              key={call.id}
              title={`Table ${call.tableNumber}: ${call.type.replaceAll("_", " ").toLowerCase()}`}
              detail={call.note ?? (accepted ? "You are on the way" : "Waiting for a waiter")}
              since={call.since}
              lateAfter={5}
            >
              <Button
                size="sm"
                variant={accepted ? "primary" : "secondary"}
                className="flex-1"
                isLoading={busyKey === call.id}
                onClick={() =>
                  void run(call.id, {
                    url: `/api/service-requests/${call.id}`,
                    body: { status: accepted ? "RESOLVED" : "ACKNOWLEDGED" },
                    done: accepted ? "Request completed" : "Marked on my way",
                  })
                }
              >
                {accepted ? "Complete" : "On my way"}
              </Button>
            </TaskCard>
          );
        })}
      </Section>

      <Section title="In the kitchen" count={pending.length} empty="No orders in progress.">
        {pending.map((order) => (
          <TaskCard
            key={order.id}
            title={`${order.place}`}
            detail={`${order.summary} · ${order.status.replaceAll("_", " ").toLowerCase()}`}
            since={order.since}
            lateAfter={20}
            urgency="calm"
          >
            {order.status === "PENDING_APPROVAL" && data.canApprove && (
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
                Send to kitchen
              </Button>
            )}
          </TaskCard>
        ))}
      </Section>

      <Section title="My tables" empty="No tables are assigned to you yet." layout="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {tables.map((table) => (
          <li key={table.id} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-zinc-900">Table {table.number}</h3>
                <p className="text-xs text-zinc-500">{table.zone}</p>
              </div>
              <Badge variant={TABLE_BADGES[table.status]}>{table.status.replaceAll("_", " ")}</Badge>
            </div>
            <div className="mt-auto flex flex-col gap-1.5">
              {table.menuUrl && (
                <a href={table.menuUrl} target="_blank" rel="noreferrer" className={linkButton}>
                  Take order
                </a>
              )}
              {table.status === "OCCUPIED" && (
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={busyKey === table.id}
                  onClick={() =>
                    void run(table.id, {
                      url: `/api/tables/${table.id}`,
                      body: { status: "NEEDS_CLEANING" },
                      done: `Cleaning requested for table ${table.number}`,
                    })
                  }
                >
                  Request cleaning
                </Button>
              )}
            </div>
          </li>
        ))}
      </Section>
    </div>
  );
}
