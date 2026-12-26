"use client";

import React, { useMemo, useState } from "react";
import {
  ChefHat,
  ChevronDown,
  ClipboardList,
  CreditCard,
  HelpCircle,
  QrCode,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";

type FaqCategory = "ALL" | "TABLES_QR" | "ORDERS" | "KITCHEN" | "PAYMENTS";

interface FaqEntry {
  id: string;
  category: Exclude<FaqCategory, "ALL">;
  question: string;
  answer: string;
}

const CATEGORY_TABS: Array<{
  id: FaqCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "ALL", label: "All Topics", icon: HelpCircle },
  { id: "TABLES_QR", label: "Tables & QR", icon: QrCode },
  { id: "ORDERS", label: "Orders", icon: ClipboardList },
  { id: "KITCHEN", label: "Kitchen Display", icon: ChefHat },
  { id: "PAYMENTS", label: "Payments", icon: CreditCard },
];

const FAQ_ITEMS: FaqEntry[] = [
  {
    id: "qr-1",
    category: "TABLES_QR",
    question: "How do table QR codes work for dine-in guests?",
    answer:
      "Each dining table receives a unique QR token pointing to /r/[restaurant-slug]/t/[code]. When a guest scans it, they see your live menu, allergens, Wi-Fi password, and can order or call a waiter without installing any app.",
  },
  {
    id: "qr-2",
    category: "TABLES_QR",
    question: "What happens if a guest scans an Occupied or Reserved table QR?",
    answer:
      "TableOS checks the table's live status upon scan. If the table is marked Occupied or Reserved, a warning banner is displayed and new QR ordering is blocked to prevent duplicate or unauthorized orders.",
  },
  {
    id: "qr-3",
    category: "TABLES_QR",
    question: "How do I use the 2D Floor Plan Designer?",
    answer:
      "Open Tables & QR or Live Floor Map and switch from Cards to Floor Map. Click Edit Layout to drag tables on the 20px snap grid, rotate them, change shapes (Round, Square, Rectangle), resize zones, and click Save Layout to persist.",
  },
  {
    id: "ord-1",
    category: "ORDERS",
    question: "How does One-Tap Order Approval work?",
    answer:
      "New guest QR orders arrive in the Needs Approval tab on Live Orders. Staff can review items and tap 1-Tap Approve to route the order to Kitchen Display, or Reject to cancel it.",
  },
  {
    id: "ord-2",
    category: "ORDERS",
    question: "Can I switch between Card and List views in Orders?",
    answer:
      "Yes! On the Orders page, use the Cards / List toggle above the order list. In Card view, you can also pick 2, 3, or 4 cards per row.",
  },
  {
    id: "kds-1",
    category: "KITCHEN",
    question: "How are orders routed to different Kitchen Stations?",
    answer:
      "Each menu item can be assigned to a Kitchen Station (e.g., Main Kitchen, Grill, Bar). On the Kitchen Display, each item displays its station badge so chefs immediately see which station handles it.",
  },
  {
    id: "kds-2",
    category: "KITCHEN",
    question: "What do the Preparation Timer colors and Priority tags mean?",
    answer:
      "Each active KDS ticket runs a live preparation timer: green under 10 minutes, amber between 10–20 minutes, and red over 20 minutes. Priority tags (NORMAL, HIGH, RUSH, VIP) highlight urgent tickets.",
  },
  {
    id: "pay-1",
    category: "PAYMENTS",
    question: "Which payment methods are supported?",
    answer:
      "TableOS supports Cash, Card, Bank Transfer, Apple Pay, Google Pay, Easypaisa, and JazzCash, plus split billing (equal or custom share) and tip tracking.",
  },
  {
    id: "pay-2",
    category: "PAYMENTS",
    question: "How do digital receipts and online card checkouts work?",
    answer:
      "When email is configured, collecting payment automatically emails a responsive digital receipt to the customer. For online delivery card checkout, Stripe/local gateway adapters verify payment server-side via webhooks.",
  },
];

export function FaqCenter() {
  const [category, setCategory] = useState<FaqCategory>("ALL");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (category !== "ALL" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <h1 className="flex items-center gap-2 text-lg sm:text-xl font-bold text-zinc-900">
          <HelpCircle className="h-5 w-5 text-amber-600 shrink-0" />
          Help &amp; Frequently Asked Questions
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          Quick answers for Tables &amp; QR, Live Orders, Kitchen Display, and Payments.
        </p>

        <div className="mt-4 relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search FAQs (e.g. QR code, timer, split bill)..."
            className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-9 pr-3 text-xs sm:text-sm text-zinc-900 outline-none focus:border-amber-500 focus:bg-white"
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {CATEGORY_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer",
                  category === tab.id
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500">
            No matching FAQ entries found for &ldquo;{search}&rdquo;.
          </div>
        ) : (
          filtered.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-zinc-50 transition-colors cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-bold text-zinc-900">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 shrink-0 text-zinc-400 transition-transform",
                      isOpen && "rotate-180 text-amber-600"
                    )}
                  />
                </button>
                {isOpen && (
                  <div className="motion-enter border-t border-zinc-100 bg-zinc-50/60 px-5 py-3.5 text-xs leading-relaxed text-zinc-600">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
