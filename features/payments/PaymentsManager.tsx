"use client";

import React, { useState } from "react";
import { CreditCard, MessageCircle, Receipt, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";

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
  splitLabel: string | null;
  payerEmail: string | null;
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
  const [refreshing, setRefreshing] = useState(false);

  const refreshData = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/payments", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setBills(json.bills ?? []);
        setPayments(json.payments ?? []);
      }
    } finally {
      setRefreshing(false);
    }
  };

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
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedBill.id,
          amount: Number(amount),
          tipAmount: Number(tipAmount || 0),
          method,
          splitLabel: splitLabel.trim(),
          payerEmail: payerEmail.trim(),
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
        variant: "success",
        title: `Payment recorded (${json.receiptNumber})`,
        description: json.emailSent
          ? "Digital receipt generated and emailed."
          : payerEmail.trim() && json.emailReason === "EMAIL_NOT_CONFIGURED"
          ? "Digital receipt saved. Add RESEND_API_KEY in env to send emails."
          : "Digital receipt generated.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openBills = bills.filter((b) => b.remainingAmount > 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">
            Payments, Split Bills &amp; Receipts
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Accept Cash, Card, Bank Transfer, Apple Pay, Google Pay, Easypaisa,
            and JazzCash with split billing and tips.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          isLoading={refreshing}
          onClick={() => void refreshData()}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh
        </Button>
      </div>

      {/* Open Bills */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          <CreditCard className="h-4 w-4 text-amber-600" />
          Open Table Bills ({openBills.length})
        </h2>

        {openBills.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-500">
            No unpaid table bills right now.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {openBills.map((bill) => (
              <div
                key={bill.id}
                className="flex items-center justify-between rounded-xl border border-zinc-200 p-4 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-zinc-900">
                      {bill.orderNumber}
                    </span>
                    <Badge variant="warning">Table {bill.tableNumber}</Badge>
                  </div>
                  <p className="mt-1 text-zinc-600">
                    Total: {formatCurrency(bill.totalAmount, currency)} · Paid:{" "}
                    {formatCurrency(bill.paidAmount, currency)}
                  </p>
                  <p className="mt-0.5 font-bold text-amber-700">
                    Remaining: {formatCurrency(bill.remainingAmount, currency)}
                  </p>
                </div>
                <Button size="sm" onClick={() => openPayModal(bill)}>
                  Collect Pay
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payment History */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          <Receipt className="h-4 w-4 text-emerald-600" />
          Recent Payments &amp; Digital Receipts ({payments.length})
        </h2>
        {payments.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-500">No payments recorded yet.</p>
        ) : (
          <div className="mt-3 divide-y divide-zinc-100">
            {payments.map((p) => (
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
                  {p.splitLabel && (
                    <span className="ml-2 text-zinc-500">({p.splitLabel})</span>
                  )}
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {formatRelativeTime(p.createdAt)}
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
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collect Payment Modal */}
      {selectedBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4">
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
              <input
                type="email"
                value={payerEmail}
                onChange={(e) => setPayerEmail(e.target.value)}
                placeholder="Receipt email (optional)"
                className="rounded-xl border border-zinc-200 px-3 py-2 text-xs"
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
