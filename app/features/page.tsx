import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Sparkles, Utensils } from "lucide-react";
import {
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  PLATFORM_FEATURES,
} from "@/lib/seo/engine";

export const metadata: Metadata = {
  title: "TableOS Features | Restaurant POS, QR Ordering, KDS, Inventory & Analytics",
  description:
    "Explore TableOS restaurant management features: POS billing, QR table ordering, kitchen display system, smart inventory, accounting, delivery management, loyalty, and business intelligence.",
  alternates: { canonical: buildCanonicalUrl("/features") },
};

export default function FeaturesIndexPage() {
  const breadcrumb = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Features", path: "/features" },
  ]);

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-zinc-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }}
      />
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
              <Utensils className="h-4.5 w-4.5" />
            </span>
            <span className="text-sm font-bold tracking-tight">TableOS</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/login" className="text-xs font-semibold text-zinc-600 hover:text-zinc-900">
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
            <Sparkles className="h-3.5 w-3.5" />
            Restaurant Operating System
          </p>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Everything built into TableOS
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600">
            Explore the implemented modules powering modern dine-in, takeaway, and delivery restaurants — from QR ordering and POS billing to inventory, accounting, and business intelligence.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_FEATURES.map((feature) => (
            <Link
              key={feature.slug}
              href={`/features/${feature.slug}`}
              className="group flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs transition-colors hover:border-amber-400"
            >
              <div>
                <h2 className="text-base font-bold text-zinc-900 group-hover:text-amber-700">
                  {feature.shortTitle}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                  {feature.summary}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                Learn more <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
