"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { filterSpeed, filterVisit, pageName, SPEED_PAGES, speedSampleRate, VISITOR_PAGES } from "@/lib/insights/reported-pages";

/** What the packages' Next.js versions would read for themselves. Vercel fills these in during its builds. */
const VERCEL = {
  framework: "next",
  basePath: process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH,
  configString: process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG,
};

/**
 * Visitor and speed statistics, each for its own list of pages. The Next.js versions of these
 * packages send a page name of their own that `beforeSend` cannot change, so it is passed in here.
 */
export function VisitorInsights() {
  const path = usePathname();
  const visited = pageName(path, VISITOR_PAGES);
  const measured = pageName(path, SPEED_PAGES);
  return (
    <>
      {visited && <Analytics {...VERCEL} route={visited} path={visited} beforeSend={filterVisit} />}
      <SpeedInsights {...VERCEL} route={measured} sampleRate={measured ? speedSampleRate(measured) : undefined} beforeSend={filterSpeed} />
    </>
  );
}
