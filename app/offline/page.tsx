import React from "react";
import Link from "next/link";
import { WifiOff, RefreshCw, Utensils } from "lucide-react";

export const metadata = {
  title: "Offline Mode — TableOS",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8f7f4] px-4 text-center text-zinc-900">
      <div className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-amber-400">
          <Utensils className="h-6 w-6" />
        </div>
        <div className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
          <WifiOff className="h-3.5 w-3.5" />
          Connection Unavailable
        </div>
        <h1 className="mt-4 text-xl font-bold tracking-tight">You are currently offline</h1>
        <p className="mt-2 text-xs leading-relaxed text-zinc-600">
          TableOS cannot reach the central server right now. Any drafts saved locally on this device remain safe and will sync automatically when your connection returns.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Reconnecting
          </Link>
        </div>
      </div>
    </div>
  );
}
