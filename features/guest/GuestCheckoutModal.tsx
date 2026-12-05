"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Receipt,
  Smartphone,
  Star,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency } from "@/lib/utils";

type PaymentMethodType =
  | "CARD"
  | "APPLE_PAY"
  | "GOOGLE_PAY"
  | "EASYPAISA"
  | "JAZZCASH"
  | "BANK_TRANSFER"
  | "CASH";

const PAYMENT_METHODS: Array<{
  id: PaymentMethodType;
  label: string;
  hint: string;
}> = [
  { id: "CARD", label: "Card", hint: "Visa / Master" },
  { id: "APPLE_PAY", label: "Apple Pay", hint: "Express" },
  { id: "GOOGLE_PAY", label: "Google Pay", hint: "Express" },
  { id: "EASYPAISA", label: "EasyPaisa", hint: "Mobile Wallet" },
  { id: "JAZZCASH", label: "JazzCash", hint: "Mobile Wallet" },
  { id: "BANK_TRANSFER", label: "Bank Transfer", hint: "IBFT / Raast" },
  { id: "CASH", label: "Cash", hint: "Pay at table" },
];

export interface GuestReceiptResult {
  paymentId: string;
  receiptId: string;
  receiptNumber: string;
  orderNumber: string;
  amount: number;
  tipAmount: number;
  totalPaid: number;
  method: string;
  splitLabel: string | null;
  payerEmail: string | null;
  emailSent?: boolean;
  emailReason?: string;
  isFullyPaid: boolean;
  remainingAmount: number;
  paidAt: string;
}

export function GuestCheckoutModal({
  slug,
  token,
  currency,
  defaultEmail,
  acceptedPaymentMethods,
  walletDetails,
  order,
  onClose,
  onSuccess,
  onLeaveReview,
}: {
  slug: string;
  token: string;
  currency: string;
  defaultEmail: string;
  acceptedPaymentMethods?: string[];
  walletDetails?: {
    bankAccountTitle?: string | null;
    bankIban?: string | null;
    easypaisaNumber?: string | null;
    jazzcashNumber?: string | null;
  };
  order: {
    id: string;
    orderNumber: string;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
  };
  onClose: () => void;
  onSuccess: () => Promise<void>;
  onLeaveReview: () => void;
}) {
  const { toast } = useToast();
  const [splitMode, setSplitMode] = useState<"FULL" | "2" | "3" | "4" | "CUSTOM">("FULL");
  const [customAmount, setCustomAmount] = useState(
    order.remainingAmount.toFixed(2)
  );
  const [tipPct, setTipPct] = useState<number | "CUSTOM">(10);
  const [customTip, setCustomTip] = useState("0");
  const availableMethods = useMemo(() => {
    if (!acceptedPaymentMethods || acceptedPaymentMethods.length === 0) {
      return PAYMENT_METHODS;
    }
    const allowed = new Set(acceptedPaymentMethods);
    const filtered = PAYMENT_METHODS.filter((m) => allowed.has(m.id));
    return filtered.length > 0 ? filtered : PAYMENT_METHODS;
  }, [acceptedPaymentMethods]);

  const [method, setMethod] = useState<PaymentMethodType>(
    () => availableMethods[0]?.id ?? "CARD"
  );
  const [payerEmail, setPayerEmail] = useState(defaultEmail);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<GuestReceiptResult | null>(null);

  const payAmount = useMemo(() => {
    if (splitMode === "FULL") return order.remainingAmount;
    if (splitMode === "CUSTOM") {
      const val = Number(customAmount);
      return Number.isFinite(val) && val > 0
        ? Math.min(val, order.remainingAmount)
        : 0;
    }
    const ways = Number(splitMode);
    return Number((order.remainingAmount / ways).toFixed(2));
  }, [customAmount, order.remainingAmount, splitMode]);

  const tipAmount = useMemo(() => {
    if (tipPct === "CUSTOM") {
      const val = Number(customTip);
      return Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : 0;
    }
    return Number(((payAmount * tipPct) / 100).toFixed(2));
  }, [customTip, payAmount, tipPct]);

  const totalCharge = Number((payAmount + tipAmount).toFixed(2));

  const splitLabel =
    splitMode === "FULL"
      ? "Full Bill"
      : splitMode === "CUSTOM"
      ? "Custom Split"
      : `Split 1/${splitMode}`;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (payAmount <= 0) {
      toast({
        variant: "error",
        title: "Invalid amount",
        description: "Payment amount must be greater than zero.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/r/${slug}/t/${token}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          amount: payAmount,
          tipAmount,
          method,
          splitLabel,
          payerEmail: payerEmail.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Payment failed",
          description: payload?.error?.message ?? "Please try again.",
        });
        return;
      }

      setReceipt(payload as GuestReceiptResult);
      await onSuccess();
      toast({
        variant: "success",
        title: "Payment successful!",
        description: payload.emailSent
          ? `Receipt ${payload.receiptNumber} emailed to ${payload.payerEmail}.`
          : payload.payerEmail && payload.emailReason === "EMAIL_NOT_CONFIGURED"
          ? `Receipt ${payload.receiptNumber} saved. Add RESEND_API_KEY to send emails.`
          : `Receipt ${payload.receiptNumber} generated.`,
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to process payment right now.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/60 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
              {receipt ? "Digital Receipt" : "Self-Checkout & Bill Split"}
            </p>
            <h3 className="text-lg font-bold text-zinc-900">
              Order {order.orderNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {receipt ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
              <p className="mt-2 text-base font-black text-emerald-950">
                Payment Confirmed!
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-800">
                Receipt #{receipt.receiptNumber}
              </p>
              {receipt.payerEmail && (
                <p className="mt-1 text-xs text-emerald-700">
                  Sent to {receipt.payerEmail}
                </p>
              )}
            </div>

            <div className="space-y-1.5 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs">
              <div className="flex justify-between text-zinc-600">
                <span>Bill Share ({receipt.splitLabel ?? "Full"})</span>
                <span className="font-semibold text-zinc-900">
                  {formatCurrency(receipt.amount, currency)}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Tip</span>
                <span className="font-semibold text-zinc-900">
                  {formatCurrency(receipt.tipAmount, currency)}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Method</span>
                <span className="font-semibold text-zinc-900">
                  {receipt.method.replaceAll("_", " ")}
                </span>
              </div>
              <div className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-black text-zinc-900">
                <span>Total Paid</span>
                <span>{formatCurrency(receipt.totalPaid, currency)}</span>
              </div>
              {receipt.payerEmail && (
                <p
                  className={cn(
                    "pt-1 text-[11px] font-medium",
                    receipt.emailSent ? "text-emerald-700" : "text-zinc-500"
                  )}
                >
                  {receipt.emailSent
                    ? `Receipt emailed to ${receipt.payerEmail}`
                    : receipt.emailReason === "EMAIL_NOT_CONFIGURED"
                    ? `Saved for ${receipt.payerEmail} (add RESEND_API_KEY in env to email)`
                    : `Saved for ${receipt.payerEmail}`}
                </p>
              )}
              {!receipt.isFullyPaid && (
                <p className="pt-1 text-[11px] font-semibold text-amber-700">
                  Remaining balance on table:{" "}
                  {formatCurrency(receipt.remainingAmount, currency)}
                </p>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={onClose}
              >
                Done
              </Button>
              <Button
                className="flex-1 gap-1.5"
                onClick={() => {
                  onClose();
                  onLeaveReview();
                }}
              >
                <Star className="h-4 w-4" />
                Rate Visit (+5 pts)
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePay} className="mt-4 space-y-4">
            {/* Balance Banner */}
            <div className="flex items-center justify-between rounded-2xl bg-zinc-50 px-4 py-3 text-xs">
              <span className="text-zinc-600">Remaining Bill Balance</span>
              <span className="text-base font-black text-zinc-900">
                {formatCurrency(order.remainingAmount, currency)}
              </span>
            </div>

            {/* Split Options */}
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-zinc-800">
                <Users className="h-3.5 w-3.5 text-amber-600" />
                Split Bill
              </p>
              <div className="grid grid-cols-5 gap-1.5">
                {(
                  [
                    { id: "FULL", label: "Full" },
                    { id: "2", label: "1/2" },
                    { id: "3", label: "1/3" },
                    { id: "4", label: "1/4" },
                    { id: "CUSTOM", label: "Custom" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSplitMode(opt.id)}
                    className={cn(
                      "rounded-xl border py-2 text-xs font-bold transition-colors",
                      splitMode === opt.id
                        ? "border-amber-600 bg-amber-600 text-white"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {splitMode === "CUSTOM" && (
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={order.remainingAmount}
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  placeholder="Enter your share amount"
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
                />
              )}
            </div>

            {/* Tip Options */}
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-zinc-800">
                <Wallet className="h-3.5 w-3.5 text-amber-600" />
                Add a Tip
              </p>
              <div className="grid grid-cols-5 gap-1.5">
                {([0, 5, 10, 15, "CUSTOM"] as const).map((pct) => (
                  <button
                    key={String(pct)}
                    type="button"
                    onClick={() => setTipPct(pct)}
                    className={cn(
                      "rounded-xl border py-2 text-xs font-bold transition-colors",
                      tipPct === pct
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                    )}
                  >
                    {pct === "CUSTOM" ? "Custom" : `${pct}%`}
                  </button>
                ))}
              </div>
              {tipPct === "CUSTOM" && (
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={customTip}
                  onChange={(e) => setCustomTip(e.target.value)}
                  placeholder="Enter tip amount"
                  className="mt-2 w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
                />
              )}
            </div>

            {/* Payment Method */}
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-zinc-800">
                <CreditCard className="h-3.5 w-3.5 text-amber-600" />
                Payment Method
              </p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {availableMethods.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMethod(m.id)}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-left transition-colors",
                      method === m.id
                        ? "border-amber-600 bg-amber-50 text-amber-950"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                    )}
                  >
                    <p className="flex items-center gap-1 text-xs font-bold">
                      <Smartphone className="h-3 w-3 shrink-0" />
                      {m.label}
                    </p>
                    <p className="text-[10px] text-zinc-500">{m.hint}</p>
                  </button>
                ))}
              </div>
              {method === "BANK_TRANSFER" &&
                (walletDetails?.bankIban || walletDetails?.bankAccountTitle) && (
                  <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                    {walletDetails.bankAccountTitle && (
                      <p className="font-semibold">
                        Account Title: {walletDetails.bankAccountTitle}
                      </p>
                    )}
                    {walletDetails.bankIban && (
                      <p className="font-mono">IBAN / Acc #: {walletDetails.bankIban}</p>
                    )}
                  </div>
                )}
              {method === "EASYPAISA" && walletDetails?.easypaisaNumber && (
                <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-950">
                  <p className="font-semibold">
                    EasyPaisa Number:{" "}
                    <span className="font-mono">{walletDetails.easypaisaNumber}</span>
                  </p>
                  {walletDetails.bankAccountTitle && (
                    <p>Title: {walletDetails.bankAccountTitle}</p>
                  )}
                </div>
              )}
              {method === "JAZZCASH" && walletDetails?.jazzcashNumber && (
                <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-[11px] text-rose-950">
                  <p className="font-semibold">
                    JazzCash Number:{" "}
                    <span className="font-mono">{walletDetails.jazzcashNumber}</span>
                  </p>
                  {walletDetails.bankAccountTitle && (
                    <p>Title: {walletDetails.bankAccountTitle}</p>
                  )}
                </div>
              )}
            </div>

            {/* Email for Receipt */}
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-zinc-800">
                <Receipt className="h-3.5 w-3.5 text-amber-600" />
                Email for Digital Receipt (optional)
              </label>
              <input
                type="email"
                value={payerEmail}
                onChange={(e) => setPayerEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
              />
            </div>

            {/* Summary */}
            <div className="space-y-1 rounded-2xl bg-zinc-50 p-3 text-xs">
              <div className="flex justify-between text-zinc-600">
                <span>Your Share ({splitLabel})</span>
                <span>{formatCurrency(payAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Tip</span>
                <span>{formatCurrency(tipAmount, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-sm font-black text-zinc-900">
                <span>Total to Pay</span>
                <span>{formatCurrency(totalCharge, currency)}</span>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full"
              size="lg"
              isLoading={submitting}
            >
              Pay {formatCurrency(totalCharge, currency)}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
