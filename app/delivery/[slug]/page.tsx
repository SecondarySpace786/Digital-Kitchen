import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getPublicDeliveryMenu } from "@/services/public-delivery.service";
import { PublicDeliveryPage } from "@/features/delivery/PublicDeliveryPage";

async function PublicDeliveryContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;

  let data: Awaited<ReturnType<typeof getPublicDeliveryMenu>>;
  try {
    data = await getPublicDeliveryMenu(slug);
  } catch {
    notFound();
  }

  return <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ slug })}`} closeWhenHidden>
      <PublicDeliveryPage initialData={data} />
    </RealtimeProvider>;
}

export default function PublicDeliveryRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8f7f4] px-4 py-8">
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="h-36 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
            <div className="h-72 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
          </div>
        </div>
      }
    >
      <PublicDeliveryContent params={params} />
    </Suspense>
  );
}
