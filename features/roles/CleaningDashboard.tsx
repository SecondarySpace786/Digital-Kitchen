"use client";

import { Button } from "@/components/ui/Button";
import type { getCleaningDashboardData } from "@/services/role-dashboards.service";
import { PageHeader, Section, StatGrid, TaskCard, useStaffAction } from "./workspace";

type CleaningData = Awaited<ReturnType<typeof getCleaningDashboardData>>;

export function CleaningDashboard({ data }: { data: CleaningData }) {
  const { run, busyKey, refresh } = useStaffAction(["Table"]);

  return (
    <div className="space-y-5">
      <PageHeader title="Cleaning Tasks" description="Tables waiting to be cleaned, longest waiting first." onRefresh={refresh} />
      <StatGrid
        stats={[
          { label: "To clean", value: data.toClean.length },
          { label: "Ready for guests", value: data.available },
          { label: "Tables", value: data.total },
        ]}
      />
      <Section title="Clean next" count={data.toClean.length} empty="Every table is clean.">
        {data.toClean.map((table) => (
          <TaskCard
            key={table.id}
            title={`Table ${table.number}`}
            detail={`${table.zone} · ${table.capacity} seats`}
            since={table.since}
            lateAfter={10}
          >
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              isLoading={busyKey === table.id}
              onClick={() =>
                void run(table.id, {
                  url: `/api/tables/${table.id}`,
                  body: { status: "AVAILABLE" },
                  done: `Table ${table.number} is ready for guests`,
                })
              }
            >
              Mark as cleaned
            </Button>
          </TaskCard>
        ))}
      </Section>
    </div>
  );
}
