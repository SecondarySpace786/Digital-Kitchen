import type { Metadata } from "next";
import React, { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  ArrowRight,
  ChefHat,
  CreditCard,
  Map,
  QrCode,
  ShieldCheck,
  Sparkles,
  Utensils,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { isPinAuthMode } from "@/lib/auth-mode";
import { JsonLd } from "@/components/seo/JsonLd";
import { SiteFooter } from "@/features/public-site/SiteFrame";
import { platformJsonLd } from "@/lib/seo/json-ld";
import { pageMetadata } from "@/lib/seo/metadata";

const DESCRIPTION = "Run your restaurant in one system: QR table ordering, POS, kitchen display, inventory, accounting, delivery, loyalty and reports. Works on any device.";

export const metadata: Metadata = pageMetadata({ title: "TableOS | Restaurant Management Software and POS", description: DESCRIPTION, path: "/" });

const PLATFORM_PILLARS = [
  {
    icon: QrCode,
    title: "QR Table Ordering",
    description:
      "Unique per-table QR menus with allergens, spice levels, modifiers, Wi-Fi access, and one-tap waiter assistance.",
  },
  {
    icon: Map,
    title: "Live Staff Floor Map",
    description:
      "Monitor table occupancy, active service calls, waiter assignments, and approve incoming orders in one tap.",
  },
  {
    icon: ChefHat,
    title: "Kitchen Display System",
    description:
      "Dedicated station routing, live prep timers, priority badges, and real-time status sync with the dining floor.",
  },
  {
    icon: CreditCard,
    title: "Flexible Table Payments",
    description:
      "Split bills, custom tips, multi-provider support (Card, Apple/Google Pay, Easypaisa, JazzCash, Cash), and email receipts.",
  },
];

async function HomeEntryResolver() {
  await connection();
  if (isPinAuthMode()) {
    const session = await auth();
    redirect(session?.user ? "/dashboard" : "/login");
  }

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-zinc-900">
      <JsonLd data={platformJsonLd(DESCRIPTION)} />
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-[#f8f7f4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
              <Utensils className="h-4.5 w-4.5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight">TableOS</span>
              <span className="ml-2 hidden rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800 sm:inline-block">
                SaaS
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/login"
              className="inline-flex h-9 items-center justify-center rounded-xl border border-zinc-200 bg-white px-3 sm:px-4 text-xs sm:text-sm font-semibold text-zinc-700 hover:bg-zinc-100 whitespace-nowrap transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3 sm:px-4 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-zinc-800 whitespace-nowrap transition-colors"
            >
              Register Restaurant
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] sm:text-xs font-semibold text-amber-800">
            <Sparkles className="h-3.5 w-3.5" />
            Multi-Tenant Smart Restaurant Operating System
          </div>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-zinc-900 sm:text-5xl leading-[1.12]">
            Every table connected.{" "}
            <span className="text-amber-700">
              One operating system for floor, kitchen, and guests.
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-base text-zinc-600 leading-relaxed max-w-2xl">
            Provision an isolated restaurant workspace in seconds. Manage QR
            tables, digital menus, live staff floor maps, kitchen display
            stations, split-bill payments, and guest engagement from one unified
            platform.
          </p>

          <div className="mt-7 grid grid-cols-1 gap-3 sm:inline-grid sm:grid-cols-2">
            <Link
              href="/register"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 whitespace-nowrap transition-colors"
            >
              Launch Your Restaurant
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 whitespace-nowrap transition-colors"
            >
              Staff &amp; Owner Sign In
            </Link>
          </div>
        </div>

        {/* Feature Grid */}
        <section className="mt-16 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs transition-all hover:border-zinc-300"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-100">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-zinc-900">
                  {pillar.title}
                </h2>
                <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
                  {pillar.description}
                </p>
              </div>
            );
          })}
        </section>

        {/* Architecture Footer Card */}
        <section className="mt-12 rounded-2xl border border-zinc-200 bg-white p-6 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-900">
                Strict Multi-Tenant Data Isolation
              </h3>
              <p className="mt-1 text-sm text-zinc-600">
                Each restaurant runs with isolated menus, tables, staff roles,
                kitchen stations, orders, and analytics backed by PostgreSQL &amp;
                Auth.js.
              </p>
            </div>
          </div>
          <Link
            href="/register"
            className="shrink-0 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-100 transition-colors text-center"
          >
            Start Free Trial
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f8f7f4]">
          <div className="h-10 w-10 skeleton rounded-xl bg-zinc-200" />
        </div>
      }
    >
      <HomeEntryResolver />
    </Suspense>
  );
}
