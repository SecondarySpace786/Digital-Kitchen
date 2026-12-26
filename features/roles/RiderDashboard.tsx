"use client";

import type { getRiderDashboardData } from "@/services/role-dashboards.service";
import { cn, formatCurrency } from "@/lib/utils";
import { useLiveRouterRefresh } from "@/components/realtime/hooks";
import type { Topic } from "@/lib/realtime/topics";
import { PageHeader, linkButton, Section, StatGrid, TaskCard } from "./workspace";

type RiderData = Awaited<ReturnType<typeof getRiderDashboardData>>;
type Stop = RiderData["active"][number];

const TOPICS: Topic[] = ["Delivery", "DeliveryRider", "Order"];

export function RiderDashboard({ data }: { data: RiderData }) {
  const { refresh } = useLiveRouterRefresh(TOPICS);
  const money = (value: number) => formatCurrency(value, data.currency);

  if (!data.linked) {
    return (
      <p className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-600">
        Your account is not linked to a rider profile yet. Ask the owner to link it under Team &amp; Roles, Assignments.
      </p>
    );
  }

  const stop = (d: Stop) => (
    <TaskCard
      key={d.id}
      title={d.customerName}
      detail={
        <>
          <p>{d.address}</p>
          <p className="font-semibold text-zinc-900">
            {d.status.replaceAll("_", " ").toLowerCase()} ·{" "}
            {d.paid ? "already paid" : `collect ${money(d.total)}`}
          </p>
        </>
      }
      since={d.createdAt}
      lateAfter={45}
    >
      <a href={`tel:${d.customerPhone}`} className={cn(linkButton, "flex-1")}>
        Call
      </a>
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.address)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(linkButton, "flex-1")}
      >
        Map
      </a>
      <a href={`/rider/${data.riderCode}`} className={cn(linkButton, "flex-1 border-amber-600 bg-amber-600 text-white hover:bg-amber-700")}>
        Update status
      </a>
    </TaskCard>
  );

  return (
    <div className="space-y-5">
      <PageHeader title="My Deliveries" description="Your assigned stops, customer contacts and collection amounts." onRefresh={refresh} />
      <StatGrid
        stats={[
          { label: "To deliver", value: data.active.length },
          { label: "Delivered", value: data.delivered.length },
        ]}
      />
      <Section title="My stops" count={data.active.length} empty="No deliveries are assigned to you.">
        {data.active.map(stop)}
      </Section>
      <Section title="Recently delivered" empty="Nothing delivered yet.">
        {data.delivered.map((d) => (
          <TaskCard key={d.id} title={d.customerName} detail={`${d.orderNumber} · ${money(d.total)}`} urgency="ready" />
        ))}
      </Section>
    </div>
  );
}
