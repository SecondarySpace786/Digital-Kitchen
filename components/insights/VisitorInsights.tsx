"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { keepPrivate, reportedPage } from "@/lib/insights/reported-pages";

/** What the packages' Next.js versions would read for themselves. Vercel fills these in during its builds. */
const VERCEL = {
  framework: "next",
  basePath: process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH,
  configString: process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG,
};

/**
 * Visitor and speed statistics for listed pages only. The Next.js versions of these packages
 * send a page name of their own that `beforeSend` cannot change, so the name is passed in here.
 */
export function VisitorInsights() {
  const page = reportedPage(usePathname());
  return (
    <>
      {page && <Analytics {...VERCEL} route={page} path={page} beforeSend={keepPrivate} />}
      <SpeedInsights {...VERCEL} route={page} beforeSend={keepPrivate} />
    </>
  );
}
