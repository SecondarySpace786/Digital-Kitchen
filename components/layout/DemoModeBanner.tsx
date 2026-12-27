"use client";

import React from "react";
import Link from "next/link";
import { FlaskConical } from "lucide-react";

export function DemoModeBanner({
  restaurantSlug,
}: {
  restaurantSlug?: string | null;
}) {
  if (!restaurantSlug || !restaurantSlug.startsWith("tableos-demo")) {
    return null;
  }

  return (
    <div className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs">
      <div className="flex items-center gap-2">
        <FlaskConical className="h-3.5 w-3.5 shrink-0" />
        <span>
          DEMO MODE — Isolated sandbox workspace (no real emails, WhatsApp, or payments are sent).
        </span>
      </div>
      <Link
        href="/dashboard/settings#demo-testing"
        className="rounded-lg bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 hover:bg-white transition-colors"
      >
        Demo Controls
      </Link>
    </div>
  );
}
