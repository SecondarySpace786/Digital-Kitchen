"use client";

import { loadJson } from "@/lib/realtime/load";
import { fetchOnce } from "@/lib/request-key";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { exitMotion } from "@/components/motion/exitMotion";
import { AnimatedList } from "@/components/motion/AnimatedList";
import React, { useState } from "react";
import { useLiveData } from "@/components/realtime/hooks";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { TOPICS } from "@/lib/realtime/topics";
import { CreditCard, MessageCircle, Receipt } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { ReceiptDeliveryPanel } from "@/components/domain/ReceiptDeliveryPanel";
import { PendingGuestPayments } from "@/features/payments/PendingGuestPayments";
import { resolveEmail } from "@/lib/email-address";
import { describeDelivery, type ReceiptDelivery } from "@/lib/receipt/delivery";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency } from "@/lib/utils";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp-link";

export interface BillSummaryRow {
  id: string;
  orderNumber: string;
  status: string;
  guestName: string | null;
  guestEmail: string | null;
  tableNumber: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  createdAt: string;
}

export interface PaymentHistoryRow {
  id: string;
  orderNumber: string;
  tableNumber: string;
  amount: number;
  tipAmount: number;
  totalPaid: number;
  method: string;
  status: string;
  awaitingReview: boolean;
  splitLabel: string | null;
  payerEmail: string | null;
  delivery: ReceiptDelivery | null;
  createdAt: string;
}

const PAYMENT_METHODS = [
  "CASH",
  "CARD",
  "BANK_TRANSFER",
  "APPLE_PAY",
  "GOOGLE_PAY",
  "EASYPAISA",
  "JAZZCASH",
] as const;

export function PaymentsManager({
  initialBills,
  initialPayments,
  currency,
}: {
  initialBills: BillSummaryRow[];
  initialPayments: PaymentHistoryRow[];
  currency: string;
}) {
  const { toast } = useToast();
  const [bills, setBills] = useState<BillSummaryRow[]>(initialBills);
  const [payments, setPayments] = useState<PaymentHistoryRow[]>(initialPayments);
  const [selectedBill, setSelectedBill] = useState<BillSummaryRow | null>(null);
  const [amount, setAmount] = useState("");
  const [tipAmount, setTipAmount] = useState("0");
  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>("CASH");
  const [splitLabel, setSplitLabel] = useState("");
  const [payerEmail, setPayerEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const PAYMENTS_PER_PAGE = 3;

  const refreshData = useLiveData(TOPICS.payments, async () => {
    const json = await loadJson<{ bills?: BillSummaryRow[]; payments?: typeof payments }>("/api/payments");
    setBills(json.bills ?? []);
    setPayments(json.payments ?? []);
  });

  const openPayModal = (bill: BillSummaryRow) => {
    setSelectedBill(bill);
    setAmount(String(bill.remainingAmount));
    setTipAmount("0");
    setSplitLabel("");
    setPayerEmail(bill.guestEmail ?? "");
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBill) return;
    setSubmitting(true);
    try {
      const res = await fetchOnce("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedBill.id,
          amount: Number(amount),
          tipAmount: Number(tipAmount || 0),
          method,
          splitLabel: splitLabel.trim(),
          payerEmail: resolveEmail(payerEmail),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Payment failed",
          description: json?.error?.message ?? "Please check the amount.",
        });
        return;
      }
      setSelectedBill(null);
      await refreshData();
      toast({
        variant: json.delivery.status === "FAILED" ? "error" : "success",
        title: `Payment recorded (${json.receiptNumber})`,
        description: describeDelivery(json.delivery),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openBills = bills.filter((b) => b.remainingAmount > 0);
  const pending = payments.filter((p) => p.awaitingReview);
  const history = payments.filter((p) => !p.awaitingReview);
  const latestBill = selectedBill && bills.find((b) => b.id === selectedBill.id);
  const billChanged =
    !!selectedBill && latestBill?.remainingAmount !== selectedBill.remainingAmount;

  const totalPaymentPages = Math.max(
    1,
    Math.ceil(history.length / PAYMENTS_PER_PAGE)
  );
  const safePaymentsPage = Math.min(paymentsPage, totalPaymentPages);
  const paginatedPayments = history.slice(
    (safePaymentsPage - 1) * PAYMENTS_PER_PAGE,
    safePaymentsPage * PAYMENTS_PER_PAGE
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900">
            Payments, Split Bills &amp; Receipts
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500">
            Accept Cash, Card, Bank Transfer, Apple Pay, Google Pay, Easypaisa,
            and JazzCash with split billing and tips.
          </p>
        </div>
        <RefreshButton onRefresh={refreshData} />
      </div>

      {/* Open Bills */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          <CreditCard className="h-4 w-4 text-amber-600" />
          Open Table Bills ({openBills.length})
        </h2>

        {openBills.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-500">
            No unpaid table bills right now.
          </p>
        ) : (
          <AnimatedList className="motion-stagger mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {openBills.map((bill) => (
              <div
                key={bill.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 p-3.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-zinc-900">
                      {bill.orderNumber}
                    </span>
                    <Badge variant="warning">Table {bill.tableNumber}</Badge>
                  </div>
                  <p className="text-zinc-600">
                    Total: {formatCurrency(bill.totalAmount, currency)} · Paid:{" "}
                    {formatCurrency(bill.paidAmount, currency)}
                  </p>
                  <p className="font-bold text-amber-700">
                    Remaining: {formatCurrency(bill.remainingAmount, currency)}
                  </p>
                </div>
                <Button
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => openPayModal(bill)}
                >
                  Collect Pay
                </Button>
              </div>
            ))}
          </AnimatedList>
        )}
      </div>

      <PendingGuestPayments payments={pending} currency={currency} onReviewed={refreshData} />

      {/* Payment History */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          <Receipt className="h-4 w-4 text-emerald-600" />
          Recent Payments &amp; Digital Receipts ({history.length})
        </h2>
        {history.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-500">No payments recorded yet.</p>
        ) : (
          <>
            <AnimatedList className="motion-stagger mt-3 divide-y divide-zinc-100">
              {paginatedPayments.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div>
                  <span className="font-mono font-bold text-zinc-900">
                    {p.orderNumber}
                  </span>{" "}
                  · Table {p.tableNumber} ·{" "}
                  <Badge variant="success">{p.method.replaceAll("_", " ")}</Badge>
                  {p.status !== "SUCCEEDED" && (
                    <span className="ml-2 font-semibold text-rose-600">{p.status.toLowerCase()}</span>
                  )}
                  {p.splitLabel && (
                    <span className="ml-2 text-zinc-500">({p.splitLabel})</span>
                  )}
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    <TimeAgo date={p.createdAt} />
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold text-zinc-900">
                      {formatCurrency(p.totalPaid, currency)}
                    </p>
                    {p.tipAmount > 0 && (
                      <p className="text-[11px] text-emerald-700">
                        Incl. {formatCurrency(p.tipAmount, currency)} tip
                      </p>
                    )}
                  </div>
                  <a
                    href={buildWhatsAppShareUrl(
                      `Digital Receipt\nOrder: ${p.orderNumber} (Table ${p.tableNumber})\nMethod: ${p.method.replaceAll("_", " ")}\nTotal Paid: ${formatCurrency(p.totalPaid, currency)}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Share receipt on WhatsApp"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                </div>
                {p.delivery && (
                  <details className="w-full">
                    <summary className="cursor-pointer text-[11px] font-semibold text-zinc-600">
                      Receipt email
                      {p.delivery.status === "FAILED" && (
                        <span className="ml-1 text-rose-600">· failed</span>
                      )}
                    </summary>
                    <div className="mt-2 max-w-md">
                      <ReceiptDeliveryPanel
                        delivery={p.delivery}
                        resendUrl={`/api/payments/${p.id}/receipt`}
                        onSent={() => void refreshData()}
                      />
                    </div>
                  </details>
                )}
              </div>
            ))}
            </AnimatedList>
            {totalPaymentPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs">
                <span className="text-zinc-500">
                  Page <strong>{safePaymentsPage}</strong> of{" "}
                  <strong>{totalPaymentPages}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={safePaymentsPage <= 1}
                    onClick={() => setPaymentsPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={safePaymentsPage >= totalPaymentPages}
                    onClick={() =>
                      setPaymentsPage((p) =>
                        Math.min(totalPaymentPages, p + 1)
                      )
                    }
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Collect Payment Modal */}
      {selectedBill && (
        <div ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4">
          <form
            onSubmit={submitPayment}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold text-zinc-900">
              Collect Payment · {selectedBill.orderNumber} (Table{" "}
              {selectedBill.tableNumber})
            </h3>
            <p className="text-xs text-zinc-500">
              Remaining balance:{" "}
              <span className="font-bold text-zinc-900">
                {formatCurrency(selectedBill.remainingAmount, currency)}
              </span>
            </p>

            {billChanged && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                This bill changed while you were working.{" "}
                {latestBill ? (
                  <button
                    type="button"
                    onClick={() => openPayModal(latestBill)}
                    className="cursor-pointer font-semibold underline"
                  >
                    Load the new balance
                  </button>
                ) : (
                  "It is no longer open."
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-semibold text-zinc-700">
                  Amount (or split share)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700">
                  Tip Amount
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={tipAmount}
                  onChange={(e) => setTipAmount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-700">
                Payment Method
              </label>
              <select
                value={method}
                onChange={(e) =>
                  setMethod(e.target.value as (typeof PAYMENT_METHODS)[number])
                }
                className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={splitLabel}
                onChange={(e) => setSplitLabel(e.target.value)}
                placeholder="Split label (e.g. Guest 1/2)"
                className="rounded-xl border border-zinc-200 px-3 py-2 text-xs"
              />
              <SmartEmailInput
                value={payerEmail}
                onChange={setPayerEmail}
                placeholder="Receipt email (optional)"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedBill(null)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" isLoading={submitting}>
                Record Payment
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
