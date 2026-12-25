import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getPublicDeliveryTracking } from "@/services/public-delivery.service";
import { PublicDeliveryTrackPage } from "@/features/delivery/PublicDeliveryTrackPage";

async function TrackingContent({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  await connection();
  const { orderId } = await params;

  let data: Awaited<ReturnType<typeof getPublicDeliveryTracking>>;
  try {
    data = await getPublicDeliveryTracking(orderId);
  } catch {
    notFound();
  }

  return <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ order: orderId })}`} closeWhenHidden>
      <PublicDeliveryTrackPage initialData={data} orderId={orderId} />
    </RealtimeProvider>;
}

export default function DeliveryTrackingRoute({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8f7f4] px-4 py-8">
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="h-44 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
            <div className="h-56 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
          </div>
        </div>
      }
    >
      <TrackingContent params={params} />
    </Suspense>
  );
}
