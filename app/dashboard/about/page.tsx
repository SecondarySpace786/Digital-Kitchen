import React, { Suspense } from "react";
import { requireTenantPageSession } from "@/lib/tenant";
import { AboutPlatformShowcase } from "@/features/about/AboutPlatformShowcase";

async function AboutContent() {
  const session = await requireTenantPageSession();
  return (
    <AboutPlatformShowcase
      restaurantName={session.restaurantName ?? "Smart Restaurant OS"}
      restaurantSlug={session.restaurantSlug ?? "workspace"}
    />
  );
}

export default function AboutPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl space-y-4">
          <div className="h-56 animate-pulse rounded-3xl border border-zinc-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        </div>
      }
    >
      <AboutContent />
    </Suspense>
  );
}
