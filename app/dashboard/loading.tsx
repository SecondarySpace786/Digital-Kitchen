/** Suspense boundary for every dashboard page, so navigations stream a skeleton. */
export default function DashboardLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <div className="h-24 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((card) => (
          <div key={card} className="h-28 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        ))}
      </div>
    </div>
  );
}
