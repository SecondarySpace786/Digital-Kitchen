"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { PaymentHistoryRow } from "@/features/payments/PaymentsManager";
import { formatCurrency } from "@/lib/utils";

/** Payments guests reported from their phones; money counts only after confirmation. */
export function PendingGuestPayments({
  payments,
  currency,
  onReviewed,
}: {
  payments: PaymentHistoryRow[];
  currency: string;
  onReviewed: () => Promise<unknown>;
}) {
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  if (payments.length === 0) return null;

  const review = async (id: string, approve: boolean) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/payments/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approve }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ variant: "error", title: "Could not update payment", description: json?.error?.message });
      } else {
        toast({ variant: "success", title: approve ? "Payment confirmed" : "Payment rejected" });
      }
      await onReviewed();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="motion-enter rounded-2xl border border-amber-300 bg-amber-50/60 p-4 sm:p-5 shadow-xs">
      <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
        <BadgeCheck className="h-4 w-4 text-amber-600" />
        Guest Payments to Confirm ({payments.length})
      </h2>
      <p className="mt-1 text-xs text-zinc-600">
        Check the money has arrived before confirming.
      </p>
      <AnimatedList className="mt-3 divide-y divide-amber-200/70">
        {payments.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
            <div>
              <span className="font-mono font-bold text-zinc-900">{p.orderNumber}</span> · Table{" "}
              {p.tableNumber} · {p.method.replaceAll("_", " ")}
              <p className="mt-0.5 text-[11px] text-zinc-500"><TimeAgo date={p.createdAt} /></p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-zinc-900">{formatCurrency(p.totalPaid, currency)}</span>
              <Button size="sm" variant="outline" disabled={busyId !== null} onClick={() => void review(p.id, false)}>
                Reject
              </Button>
              <Button size="sm" isLoading={busyId === p.id} disabled={busyId !== null} onClick={() => void review(p.id, true)}>
                Confirm
              </Button>
            </div>
          </div>
        ))}
      </AnimatedList>
    </div>
  );
}
