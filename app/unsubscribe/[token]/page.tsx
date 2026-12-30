import React, { Suspense } from "react";
import type { Metadata } from "next";
import { UnsubscribeForm } from "@/features/campaigns/UnsubscribeForm";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function Content({ params }: { params: Promise<{ token: string }> }) {
  return <UnsubscribeForm token={(await params).token} />;
}

export default function UnsubscribePage(props: { params: Promise<{ token: string }> }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f8f7f4] p-4">
      <Suspense fallback={<div className="skeleton h-48 w-full max-w-md rounded-2xl" />}><Content params={props.params} /></Suspense>
    </main>
  );
}
