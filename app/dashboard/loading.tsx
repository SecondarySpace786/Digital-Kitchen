import { PageSkeleton } from "@/components/ui/PageSkeleton";

/** Suspense boundary for every dashboard page, so navigations stream a skeleton. */
export default function DashboardLoading() {
  return <PageSkeleton stats={4} layout="panels" />;
}
