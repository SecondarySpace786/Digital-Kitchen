import React, { Suspense } from "react";
import { requireTenantPageSession } from "@/lib/tenant";
import { AboutPlatformShowcase } from "@/features/about/AboutPlatformShowcase";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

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
      fallback={<PageSkeleton layout="panels" />}
    >
      <AboutContent />
    </Suspense>
  );
}
