import React from "react";
import type { Metadata } from "next";
import { AppUpdateNotice } from "@/features/sync/AppUpdateNotice";
import { appMetadata, appViewport } from "@/lib/offline/app-metadata";

export const metadata: Metadata = { ...appMetadata, title: "Offline", robots: { index: false, follow: false } };
export const viewport = appViewport;

/** These pages are stored on every staff device, so they hold no data of any restaurant. */
export default function OfflineLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-[#f8f7f4] text-zinc-900"><AppUpdateNotice />{children}</div>;
}
