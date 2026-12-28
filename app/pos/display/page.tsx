"use client";

import React, { useEffect, useState } from "react";
import { Utensils } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface DisplayState {
  restaurantName: string;
  logoUrl?: string | null;
  currency: string;
  orderType: string;
  tableNumber?: string | null;
  guestName?: string;
  items: Array<{ name: string; quantity: number; total: number }>;
  totals: {
    subtotal: number;
    totalDiscount: number;
    taxAmount: number;
    serviceCharge: number;
    deliveryFee: number;
    grandTotal: number;
  };
}

export default function PosCustomerDisplayPage() {
  const [state, setState] = useState<DisplayState | null>(null);

  useEffect(() => {
    const read = () => {
      try {
        const raw = window.localStorage.getItem("tableos_pos_customer_display");
        if (raw) setState(JSON.parse(raw) as DisplayState);
      } catch {
        // ignore
      }
    };
    read();
    const id = setInterval(read, 800);
    window.addEventListener("storage", read);
    return () => {
      clearInterval(id);
      window.removeEventListener("storage", read);
    };
  }, []);

  if (!state) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8f7f4] p-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-900 text-amber-400">
          <Utensils className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-zinc-900">Welcome!</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Your order summary will appear here as items are added.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f8f7f4] p-6 sm:p-10">
      <header className="flex items-center justify-between border-b border-zinc-200 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-amber-400">
            <Utensils className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-zinc-900">
              {state.restaurantName}
            </h1>
            <p className="text-xs text-zinc-500">
              {state.orderType.replaceAll("_", " ")}
              {state.tableNumber ? ` · Table ${state.tableNumber}` : ""}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
          {state.guestName || "Guest"}
        </span>
      </header>

      <main className="flex-1 py-6">
        {state.items.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-lg font-semibold text-zinc-400">
            Thank you for visiting! Ready for your order.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 rounded-3xl border border-zinc-200 bg-white px-6 py-2 shadow-xs">
            {state.items.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                className="flex items-center justify-between py-4 text-base"
              >
                <span className="font-semibold text-zinc-900">
                  {item.quantity} × {item.name}
                </span>
                <span className="font-bold text-zinc-900">
                  {formatCurrency(item.total, state.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="rounded-3xl border border-zinc-200 bg-zinc-900 p-6 text-white shadow-lg">
        <div className="flex items-center justify-between text-2xl font-extrabold sm:text-3xl">
          <span>Total Due</span>
          <span className="text-amber-400">
            {formatCurrency(state.totals.grandTotal, state.currency)}
          </span>
        </div>
      </footer>
    </div>
  );
}
