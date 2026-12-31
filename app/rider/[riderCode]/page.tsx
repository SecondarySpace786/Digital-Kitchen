import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { deliveryReady } from "@/services/delivery/ready";
import { getRiderPortalData } from "@/services/rider-portal.service";
import { RiderPortalPage } from "@/features/delivery/RiderPortalPage";

async function RiderPortalContent({
  params,
}: {
  params: Promise<{ riderCode: string }>;
}) {
  await connection();
  if (await deliveryReady()) redirect("/dashboard/rider");
  const { riderCode } = await params;

  let data: Awaited<ReturnType<typeof getRiderPortalData>>;
  try {
    data = await getRiderPortalData(riderCode);
  } catch {
    notFound();
  }

  return <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ rider: riderCode })}`} closeWhenHidden>
      <RiderPortalPage initialData={data} riderCode={riderCode} />
    </RealtimeProvider>;
}

export default function RiderPortalRoute({
  params,
}: {
  params: Promise<{ riderCode: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8f7f4] px-4 py-8">
          <div className="mx-auto max-w-xl space-y-4">
            <div className="h-24 skeleton rounded-3xl border border-zinc-200 bg-white" />
            <div className="h-56 skeleton rounded-3xl border border-zinc-200 bg-white" />
          </div>
        </div>
      }
    >
      <RiderPortalContent params={params} />
    </Suspense>
  );
}
