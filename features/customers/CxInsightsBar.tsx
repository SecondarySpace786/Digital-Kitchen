"use client";

import React, { useEffect, useState } from "react";
import { Flag, MessageSquareHeart, Repeat, ShoppingBag, Star, Users } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface InsightsData {
  totalCustomers: number;
  newCustomers: number;
  returningCustomers: number;
  orderCount: number;
  averageOrderValue: number;
  averageRating: number;
  reviewCount: number;
  pendingComplaints: number;
  resolvedComplaints: number;
}

export function CxInsightsBar({ currency }: { currency: string }) {
  const [data, setData] = useState<InsightsData | null>(null);
  const [days, setDays] = useState(30);

  useEffect(() => {
    fetch(`/api/cx/insights?days=${days}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.insights) setData(json.insights);
      })
      .catch(() => undefined);
  }, [days]);

  if (!data) return null;

  const cards = [
    { label: "Total Customers", value: String(data.totalCustomers), sub: `+${data.newCustomers} new`, icon: Users },
    { label: "Returning Guests", value: String(data.returningCustomers), sub: "2+ visits", icon: Repeat },
    { label: "Avg Order Value", value: formatCurrency(data.averageOrderValue, currency), sub: `${data.orderCount} orders`, icon: ShoppingBag },
    { label: "Avg Rating", value: data.reviewCount > 0 ? data.averageRating.toFixed(1) : "—", sub: `${data.reviewCount} reviews`, icon: Star },
    { label: "Complaints", value: String(data.pendingComplaints), sub: `${data.resolvedComplaints} resolved`, icon: Flag },
  ];

  return (
    <div className="mb-5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500">
          <MessageSquareHeart className="h-3.5 w-3.5 text-amber-500" />
          Customer Experience Insights
        </span>
        <div className="inline-flex gap-1 rounded-xl border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={
                days === d
                  ? "cursor-pointer rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                  : "cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold text-zinc-500 hover:text-zinc-900"
              }
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map(({ label, value, sub, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-zinc-500">{label}</span>
              <Icon className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <p className="mt-1 text-lg font-bold text-zinc-900 dark:text-zinc-100">{value}</p>
            <p className="text-[11px] text-zinc-500">{sub}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
