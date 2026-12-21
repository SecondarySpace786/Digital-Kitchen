import React, { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { isPinAuthMode } from "@/lib/auth-mode";
import { BrandMark, BrandWordmark } from "@/components/layout/BrandMark";
import { buttonClasses } from "@/components/ui/button-classes";
import { ServiceRail } from "@/features/auth/AuthShell";

const SERVICE_FLOW = [
  { title: "Guest scans the table", body: "Each table has its own QR menu with photos, allergens, sizes and add-ons." },
  { title: "Staff approve in one tap", body: "Orders land on the live floor map and order queue, routed by station." },
  { title: "The kitchen cooks to time", body: "The kitchen display shows timers, priorities and what is ready to go." },
  { title: "The table pays its way", body: "Split the bill, add a tip and pay by card, wallet, transfer or cash." },
];

const MODULES = [
  ["Live floor map", "Drag-and-drop layout with table states and service calls as they happen."],
  ["Orders & kitchen display", "One queue for dine-in, takeaway and delivery, with station routing."],
  ["Delivery & riders", "Area pricing, auto-assign, live tracking links and in-app rider chat."],
  ["Bookings & waitlist", "Online reservations and a walk-in queue with WhatsApp updates."],
  ["Customers & loyalty", "Visit history, points and win-back campaigns for quiet regulars."],
  ["Payments & receipts", "Card, Apple Pay, Google Pay, EasyPaisa, JazzCash, transfer and cash."],
];

async function HomeEntryResolver() {
  await connection();
  if (isPinAuthMode()) {
    const session = await auth();
    redirect(session?.user ? "/dashboard" : "/login");
  }

  return (
    <div className="min-h-screen bg-canvas text-zinc-900">
      <header className="sticky top-0 z-30 border-b border-zinc-200/70 bg-[color-mix(in_oklab,var(--canvas)_85%,transparent)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg">
            <BrandMark />
            <BrandWordmark />
          </Link>
          <nav className="flex items-center gap-2">
            <Link href="/login" className={buttonClasses({ variant: "ghost", size: "sm" })}>
              Sign in
            </Link>
            <Link href="/register" className={buttonClasses({ variant: "primary", size: "sm" })}>
              Open your restaurant
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-14 pb-20 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pt-20">
          <div className="animate-rise-in">
            <h1 className="font-display text-[42px] leading-[1.05] font-medium tracking-tight text-zinc-900 sm:text-[54px]">
              Run the whole room from one screen.
            </h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-zinc-600">
              TableOS connects QR ordering, the floor, the kitchen, delivery riders
              and payments, so your team spends service with guests, not with
              paper tickets.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className={buttonClasses({ variant: "secondary", size: "lg" })}>
                Open your restaurant
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/login" className={buttonClasses({ variant: "outline", size: "lg" })}>
                Staff sign in
              </Link>
            </div>
          </div>
          <div className="min-w-0 rounded-[28px] bg-[var(--sidebar)] p-6 shadow-2xl sm:p-10">
            <ServiceRail />
          </div>
        </section>

        <section className="border-y border-zinc-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="font-display text-3xl font-medium text-zinc-900">
              How a table flows through TableOS
            </h2>
            <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {SERVICE_FLOW.map((step, index) => (
                <li key={step.title} className="relative border-t-2 border-zinc-900 pt-5">
                  <span className="font-display text-sm text-amber-700">Step {index + 1}</span>
                  <h3 className="mt-1 text-base font-semibold text-zinc-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[320px_1fr]">
          <div>
            <h2 className="font-display text-3xl font-medium text-zinc-900">
              Everything the floor needs
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600">
              Each restaurant gets a private workspace. Menus, staff, orders and
              guests never mix between tenants.
            </p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Tenant-isolated by design
            </p>
          </div>
          <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {MODULES.map(([name, body]) => (
              <div key={name} className="border-l-2 border-amber-400 pl-4">
                <dt className="text-[15px] font-semibold text-zinc-900">{name}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-zinc-600">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] bg-[var(--sidebar)] p-8 text-white sm:flex-row sm:items-center sm:p-12">
            <p className="max-w-xl font-display text-[30px] leading-tight font-medium">
              Set up tables, menu and QR codes before tonight&apos;s service.
            </p>
            <Link href="/register" className={buttonClasses({ variant: "secondary", size: "lg" })}>
              Get started
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 px-4 py-6 text-center text-xs text-zinc-500">
        TableOS · Restaurant operating system
      </footer>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas">
          <div className="skeleton h-10 w-10" />
        </div>
      }
    >
      <HomeEntryResolver />
    </Suspense>
  );
}
