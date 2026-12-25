"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SmartEmailInput } from "@/components/ui/SmartEmailInput";
import { resolveEmail } from "@/lib/email-address";
import { describeDelivery, type ReceiptDelivery } from "@/lib/receipt/delivery";
import { cn } from "@/lib/utils";

/** Shows what happened to the receipt email and re-sends it (never the payment). */
export function ReceiptDeliveryPanel({
  delivery: initial,
  resendUrl,
  onSent,
}: {
  delivery: ReceiptDelivery;
  resendUrl: string;
  onSent?: () => void;
}) {
  const [delivery, setDelivery] = useState(initial);
  const [email, setEmail] = useState(initial.recipient ?? "");
  const [sending, setSending] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const resend = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (sending) return;
    setSending(true);
    setRequestError(null);
    try {
      const res = await fetch(resendUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resolveEmail(email) }),
      });
      const body = await res.json();
      if (!res.ok) {
        setRequestError(body?.error?.message ?? "Unable to send the receipt.");
        return;
      }
      setDelivery(body as ReceiptDelivery);
      onSent?.();
    } catch {
      setRequestError("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-2 text-left">
      <p
        role="status"
        className={cn(
          "break-words text-[11px] font-medium",
          delivery.status === "FAILED" ? "text-rose-600" : "text-zinc-600"
        )}
      >
        {describeDelivery(delivery)}
      </p>
      <form onSubmit={resend} className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <SmartEmailInput
            value={email}
            onChange={setEmail}
            required
            placeholder="Receipt email"
          />
        </div>
        <Button type="submit" size="sm" variant="outline" isLoading={sending}>
          {delivery.status === "NOT_REQUESTED" ? "Send Receipt" : "Resend Receipt"}
        </Button>
      </form>
      {requestError && (
        <p role="alert" className="text-[11px] font-medium text-rose-600">
          {requestError}
        </p>
      )}
    </div>
  );
}
