import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getPublicDeliveryTracking } from "@/services/public-delivery.service";
import { TrackingPage } from "@/features/delivery/public/TrackingPage";
import { deliveryReady } from "@/services/delivery/ready";
import { getTracking } from "@/services/delivery/tracking.service";
import { PublicDeliveryTrackPage } from "@/features/delivery/PublicDeliveryTrackPage";

async function TrackingContent({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  await connection();
  const { orderId } = await params;

  if (await deliveryReady()) {
    const first = await getTracking(orderId).catch(() => null);
    if (!first) notFound();
    return <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ order: first.orderId })}`} closeWhenHidden><TrackingPage first={first} /></RealtimeProvider>;
  }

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
            <div className="h-44 skeleton rounded-3xl border border-zinc-200 bg-white" />
            <div className="h-56 skeleton rounded-3xl border border-zinc-200 bg-white" />
          </div>
        </div>
      }
    >
      <TrackingContent params={params} />
    </Suspense>
  );
}
