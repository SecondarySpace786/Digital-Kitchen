import { cn } from "@/lib/utils";

const CARD = "rounded-2xl border border-zinc-200 bg-white p-5";

function Bone({ className }: { className: string }) {
  return <div className={cn("skeleton rounded-md", className)} />;
}

function StatCard() {
  return (
    <div className={CARD}>
      <div className="flex items-start justify-between">
        <div className="space-y-3">
          <Bone className="h-3 w-24" />
          <Bone className="h-7 w-16" />
        </div>
        <Bone className="h-10 w-10 rounded-xl" />
      </div>
      <Bone className="mt-4 h-3 w-32" />
    </div>
  );
}

const BODIES = {
  table: (
    <div className={cn(CARD, "space-y-4")}>
      {[1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex items-center gap-3">
          <Bone className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Bone className="h-3 w-1/3" />
            <Bone className="h-3 w-1/2" />
          </div>
          <Bone className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  ),
  cards: (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[1, 2, 3, 4, 5, 6].map((card) => (
        <div key={card} className={cn(CARD, "space-y-3")}>
          <div className="flex justify-between">
            <Bone className="h-5 w-24" />
            <Bone className="h-5 w-16 rounded-full" />
          </div>
          <Bone className="h-3 w-full" />
          <Bone className="h-3 w-2/3" />
          <Bone className="h-9 w-full rounded-xl" />
        </div>
      ))}
    </div>
  ),
  panels: (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {["lg:col-span-2", ""].map((span) => (
        <div key={span} className={cn(CARD, "space-y-4", span)}>
          <Bone className="h-4 w-48" />
          <Bone className="h-40 w-full rounded-xl" />
          <Bone className="h-3 w-3/4" />
          <Bone className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  ),
};

/** Placeholder shaped like a dashboard page: heading, statistics, then content. */
export function PageSkeleton({ stats = 0, layout = "table" }: { stats?: number; layout?: keyof typeof BODIES }) {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <div className={cn(CARD, "flex items-center justify-between gap-4")}>
        <div className="min-w-0 flex-1 space-y-3">
          <Bone className="h-5 w-56 max-w-full" />
          <Bone className="h-3 w-96 max-w-full" />
        </div>
        <Bone className="h-9 w-28 shrink-0 rounded-xl" />
      </div>
      {stats > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: stats }, (_, card) => (
            <StatCard key={card} />
          ))}
        </div>
      )}
      {BODIES[layout]}
    </div>
  );
}
