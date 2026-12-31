"use client";

import React, { useState } from "react";
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  CalendarCheck,
  CheckCircle2,
  ChefHat,
  Copy,
  CreditCard,
  Database,
  Gamepad2,
  Layers,
  Map,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Sparkles,
  Utensils,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { BilingualGuideModal } from "@/components/ui/BilingualGuideModal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { FULL_SYSTEM_GUIDE } from "@/config/system-guides";

const CORE_MODULES = [
  {
    icon: QrCode,
    title: "QR Table Ordering & Tent Cards",
    desc: "Instant contactless menu with custom sizes, add-ons, live ETA countdown, and printable double-sided branded table tent cards.",
  },
  {
    icon: ChefHat,
    title: "Real-Time Kitchen Display (KDS)",
    desc: "Station-based ticket routing with 5-second live sync, priority badges, and 1-tap Preparing / Ready / Served workflow.",
  },
  {
    icon: Bot,
    title: "Dual AI Assistants (Guest + Staff)",
    desc: "Customer AI Menu Assistant (English + Roman Urdu) & Staff Operations AI Assistant for instant sales, team, and QR insights.",
  },
  {
    icon: CreditCard,
    title: "Split Bills, Tips & Digital Receipts",
    desc: "Accept Card, Cash, Bank Transfer, Apple Pay, Google Pay, JazzCash & Easypaisa with instant Email & WhatsApp receipts.",
  },
  {
    icon: Map,
    title: "Live Floor Map & Service Alerts",
    desc: "Visual table occupancy, waiter assignments, live Call Waiter / Water / Bill alerts with sound chimes & 1-click Clear All.",
  },
  {
    icon: Award,
    title: "Loyalty CRM & Visit Tracking",
    desc: "Automatic customer profiles, visit counters, 50-pt reward unlocks (15% off), and multi-category feedback with +5 bonus pts.",
  },
  {
    icon: Gamepad2,
    title: "Table Games & Cross-Table Duels",
    desc: "Keep guests entertained while food is prepared with Tic-Tac-Toe, Food Trivia, Word Duel, and cross-table challenges.",
  },
  {
    icon: CalendarCheck,
    title: "Online Table Booking & Waitlist",
    desc: "Dedicated /book/[slug] reservation & live waitlist portal with QR code, WhatsApp country-code validation & instant alerts.",
  },
  {
    icon: BarChart3,
    title: "Business Analytics & Daily Z-Report",
    desc: "Sales, profit, menu and customer reports, forecasts, simulators, saved and scheduled reports, and the printable daily Z-Report.",
  },
  {
    icon: Database,
    title: "Data Backup & JSON/CSV Export",
    desc: "One-click full workspace JSON snapshot, Orders CSV export, and safe schema-validated restore.",
  },
];

const PACKAGES = [
  {
    name: "Starter Café",
    price: "Single Branch",
    highlight: false,
    features: [
      "Up to 15 Tables & Branded QR Tent Cards",
      "QR Menu, Combos & Live Order ETA",
      "Kitchen Display & Floor Map",
      "Cash, Card & Mobile Wallet Billing",
    ],
  },
  {
    name: "Growth Pro",
    price: "Most Popular",
    highlight: true,
    features: [
      "Unlimited Tables, Stations & Staff Roles",
      "Dual AI Assistants (Guest AI Menu + Staff AI)",
      "Loyalty CRM, Split Bills & Email/WhatsApp Receipts",
      "Table Games, Online Booking & Live Waitlist",
      "Business Analytics, Daily Z-Report & JSON Backup",
    ],
  },
  {
    name: "Enterprise Chain",
    price: "Multi-Branch",
    highlight: false,
    features: [
      "Multi-Tenant Restaurant Isolation",
      "Super Admin Control Center",
      "Custom Domain & Branded Email Sender",
      "Dedicated Cloud PostgreSQL & Priority Support",
    ],
  },
];

export function AboutPlatformShowcase({
  restaurantName,
  restaurantSlug,
}: {
  restaurantName: string;
  restaurantSlug: string;
}) {
  const { toast } = useToast();
  const [guideOpen, setGuideOpen] = useState(false);

  const copyDemoPitch = async () => {
    const base = typeof window !== "undefined" ? window.location.origin : "";
    const text = `TableOS — Smart Restaurant Operating System\nLive Workspace: ${restaurantName}\nDashboard: ${base}/dashboard\nOnline Booking: ${base}/book/${restaurantSlug}`;
    await navigator.clipboard.writeText(text);
    toast({
      variant: "success",
      title: "Product demo summary copied!",
      description: "Ready to share with restaurant owners.",
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-800 p-7 sm:p-9 text-white shadow-xl">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">
            <Sparkles className="h-3 w-3" />
            TableOS v2.0 Commercial Edition
          </Badge>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            Production Ready · Multi-Tenant SaaS
          </span>
        </div>

        <div className="mt-4 max-w-3xl space-y-2">
          <h1 className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight sm:text-2xl">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950">
              <Utensils className="h-4.5 w-4.5" />
            </span>
            TableOS — Smart Restaurant Operating System
          </h1>
          <p className="text-xs sm:text-sm leading-relaxed text-zinc-300">
            A complete, modern restaurant &amp; café operating system combining
            contactless QR dining, real-time Kitchen Display (KDS), AI Menu
            &amp; Operations Assistants, split billing, loyalty CRM, table
            games, and online reservations in one ultra-fast platform.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <Button
            variant="secondary"
            onClick={() => setGuideOpen(true)}
            className="h-9 sm:h-10 justify-center px-2 sm:px-4 text-[11px] sm:text-sm whitespace-nowrap"
            leftIcon={<BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />}
          >
            <span className="sm:hidden">A–Z Guide</span>
            <span className="hidden sm:inline">Complete A–Z System Guide</span>
          </Button>
          <Button
            variant="outline"
            className="h-9 sm:h-10 justify-center border-white/20 bg-white/10 px-2 sm:px-4 text-[11px] sm:text-sm text-white hover:bg-white/20 whitespace-nowrap"
            onClick={() => void copyDemoPitch()}
            leftIcon={<Copy className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />}
          >
            <span className="sm:hidden">Copy Pitch</span>
            <span className="hidden sm:inline">Copy Demo Pitch &amp; Links</span>
          </Button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `Assalam o Alaikum! Check out TableOS — Smart Restaurant OS for ${restaurantName}. Complete QR Menu, KDS, AI Assistant, Split Bills & Bookings.`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-emerald-500/40 bg-emerald-600 px-2 sm:px-4 text-[11px] sm:text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap transition-colors"
          >
            <MessageCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span className="sm:hidden">WhatsApp</span>
            <span className="hidden sm:inline">Share on WhatsApp</span>
          </a>
        </div>

        {/* Highlights Strip */}
        <div className="mt-7 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 sm:grid-cols-4 text-xs">
          <div>
            <p className="text-zinc-400">Live Sync Speed</p>
            <p className="mt-0.5 text-base font-bold text-amber-400">
              5s Auto-Refresh
            </p>
          </div>
          <div>
            <p className="text-zinc-400">Architecture</p>
            <p className="mt-0.5 text-base font-bold text-white">
              Multi-Tenant Cloud
            </p>
          </div>
          <div>
            <p className="text-zinc-400">AI Powered</p>
            <p className="mt-0.5 text-base font-bold text-emerald-400">
              Guest + Staff Bots
            </p>
          </div>
          <div>
            <p className="text-zinc-400">Theme &amp; UX</p>
            <p className="mt-0.5 text-base font-bold text-white">
              Light &amp; Dark Mode
            </p>
          </div>
        </div>
      </section>

      {/* Complete Feature Suite */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
              <Layers className="h-4.5 w-4.5 text-amber-600" />
              Everything Included in TableOS
            </h2>
            <p className="text-xs text-zinc-500">
              10 integrated modules built to increase table turnover, order value
              &amp; repeat guests
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CORE_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.title}
                className="flex items-start gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-zinc-900">
                    {mod.title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-600">
                    {mod.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Commercial Licensing / Packages */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
            <ShieldCheck className="h-4.5 w-4.5 text-emerald-600" />
            Commercial Licensing &amp; Deployment Tiers
          </h2>
          <p className="text-xs text-zinc-500">
            Ready to deploy for independent cafés, fine-dining restaurants, or
            multi-branch chains
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PACKAGES.map((pkg) => (
            <div
              key={pkg.name}
              className={
                pkg.highlight
                  ? "rounded-2xl border-2 border-amber-500 bg-amber-50/40 p-5 space-y-3"
                  : "rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 space-y-3"
              }
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-zinc-900">{pkg.name}</h3>
                <Badge variant={pkg.highlight ? "warning" : "neutral"}>
                  {pkg.price}
                </Badge>
              </div>
              <ul className="space-y-2 text-xs text-zinc-700">
                {pkg.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <BilingualGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        guide={FULL_SYSTEM_GUIDE}
      />
    </div>
  );
}
