import type { Metadata } from "next";
import { RealtimeProvider } from "@/components/realtime/RealtimeProvider";
import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getPublicDeliveryMenu } from "@/services/public-delivery.service";
import { PublicDeliveryPage } from "@/features/delivery/PublicDeliveryPage";
import { BranchNotice } from "@/features/public-site/BranchNotice";
import { ProfileLink } from "@/features/public-site/parts";
import { NOT_LISTED, restaurantMetadata } from "@/lib/seo/metadata";
import { searchablePages } from "@/lib/seo/visibility";
import { getPublicVenue } from "@/services/seo/public-profile.service";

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

  const venue = await getPublicVenue(slug);
  return (
    <>
      <BranchNotice venue={venue} />
      <main>
        <RealtimeProvider url={`/api/realtime?${new URLSearchParams({ slug })}`} closeWhenHidden>
          <PublicDeliveryPage initialData={data} />
        </RealtimeProvider>
      </main>
      <ProfileLink venue={venue} />
    </>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await connection();
  const venue = await getPublicVenue((await params).slug);
  return venue ? restaurantMetadata("delivery", venue, searchablePages(venue.facts).delivery) : NOT_LISTED;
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
            <div className="h-36 skeleton rounded-3xl border border-zinc-200 bg-white" />
            <div className="h-72 skeleton rounded-3xl border border-zinc-200 bg-white" />
          </div>
        </div>
      }
    >
      <PublicDeliveryContent params={params} />
    </Suspense>
  );
}
