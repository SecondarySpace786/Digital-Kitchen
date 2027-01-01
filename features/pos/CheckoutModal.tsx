"use client";

import React, { useState } from "react";
import { CheckCircle2, Delete } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { sumMoney } from "@/lib/finance/money";
import { changeDue, splitEqually } from "@/lib/pos/payments";
import { formatCurrency } from "@/lib/utils";
import { PAYMENT_METHODS } from "@/lib/validations/pos";
import { methodLabel } from "@/lib/pos/receipt";
import { choice, field } from "./styles";

export type Method = (typeof PAYMENT_METHODS)[number];

export interface Payment {
  tenders: { method: Method; amount: number; label?: string }[];
  tip: number;
  cashReceived: number;
  email: string;
  handOver: boolean;
}

interface CheckoutProps {
  currency: string;
  /** The bill still owed, before any tip. */
  due: number;
  email: string;
  canHandOver: boolean;
  busy: boolean;
  unconfirmed: boolean;
  /** Without a connection only cash can be recorded. */
  cashOnly: boolean;
  onClose: () => void;
  onPay: (payment: Payment) => void;
}

const NOTES = [10, 20, 50, 100, 500, 1000, 5000];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];

export function CheckoutModal({ currency, due, email: initialEmail, canHandOver, busy, unconfirmed, cashOnly, onClose, onPay }: CheckoutProps) {
  const money = (value: number) => formatCurrency(value, currency);
  const [shares, setShares] = useState<{ method: Method; amount: string }[]>([{ method: "CASH", amount: String(due) }]);
  const [tip, setTip] = useState("");
  const [received, setReceived] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [handOver, setHandOver] = useState(false);

  const tipValue = Number(tip) || 0;
  const paying = sumMoney(shares.map((s) => Number(s.amount) || 0));
  const remaining = sumMoney([due, -paying]);
  // The tip travels with the first payment.
  const cashOwed = sumMoney([
    ...shares.filter((s) => s.method === "CASH").map((s) => Number(s.amount) || 0),
    shares[0].method === "CASH" ? tipValue : 0,
  ]);
  const cash = Number(received) || 0;
  const problem =
    cashOnly && shares.some((s) => s.method !== "CASH") ? "Without a connection only cash can be taken."
    : remaining < 0 ? `That is ${money(-remaining)} more than the bill.`
    : shares.some((s) => !(Number(s.amount) > 0)) ? "Every payment needs an amount."
    : cash > 0 && cash < cashOwed ? `Cash received is ${money(sumMoney([cashOwed, -cash]))} short.`
    : "";

  const split = (parts: number) => setShares(splitEqually(due, parts).map((amount) => ({ method: "CASH", amount: String(amount) })));
  const patch = (index: number, change: Partial<(typeof shares)[number]>) =>
    setShares((current) => current.map((s, i) => (i === index ? { ...s, ...change } : s)));
  const press = (key: string) =>
    setReceived((value) =>
      key === "back" ? value.slice(0, -1) : key === "." && value.includes(".") ? value : value + key,
    );

  const pay = () =>
    onPay({
      tenders: shares.map((s, i) => ({
        method: s.method,
        amount: Number(s.amount),
        ...(shares.length > 1 ? { label: `Guest ${i + 1}/${shares.length}` } : {}),
      })),
      tip: tipValue,
      cashReceived: cashOwed ? cash : 0,
      email,
      handOver,
    });

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title="Checkout"
      description={`Due ${money(due)}${tipValue ? ` plus ${money(tipValue)} tip` : ""}`}
      footer={
        <>
          {problem && <p className="mr-auto text-xs font-semibold text-rose-600">{problem}</p>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="secondary" isLoading={busy} disabled={Boolean(problem)} leftIcon={<CheckCircle2 className="h-4 w-4" />} onClick={pay}>
            {unconfirmed && !cashOnly ? "Check and complete" : `Take ${money(sumMoney([paying, tipValue]))}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {unconfirmed && !cashOnly && (
          <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
            The server did not reply, so this payment is not confirmed. Press the button again: it cannot charge twice.
          </p>
        )}
        {cashOnly && (
          <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
            No connection. Cash is recorded on this device and counts once the server has it. Card and wallet payments need a connection.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-zinc-600">Split:</span>
          {[1, 2, 3, 4, 5, 6].map((parts) => (
            <button key={parts} type="button" onClick={() => split(parts)} className={choice(shares.length === parts)}>
              {parts === 1 ? "No split" : parts}
            </button>
          ))}
        </div>

        {shares.map((share, index) => (
          <div key={index} className="space-y-2 rounded-2xl border border-zinc-200 p-3">
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-xs font-bold text-zinc-700">{shares.length > 1 ? `Guest ${index + 1}` : "Amount"}</span>
              <input type="number" min={0} inputMode="decimal" value={share.amount} onChange={(e) => patch(index, { amount: e.target.value })} aria-label={`Amount ${index + 1}`} className={field} />
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {PAYMENT_METHODS.map((method) => (
                <button key={method} type="button" aria-pressed={share.method === method} disabled={cashOnly && method !== "CASH"} title={cashOnly && method !== "CASH" ? "Needs a connection" : undefined} onClick={() => patch(index, { method })} className={choice(share.method === method)}>
                  {methodLabel(method)}
                </button>
              ))}
            </div>
          </div>
        ))}
        {remaining > 0 && <p className="text-xs font-semibold text-amber-700">Part payment: {money(remaining)} stays on the bill.</p>}

        {cashOwed > 0 && (
          <div className="grid gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-700">
                Cash received
                <input type="number" min={0} inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(cashOwed)} className={`${field} mt-1 text-base font-extrabold`} />
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setReceived(String(cashOwed))} className={choice(cash === cashOwed)}>Exact</button>
                {NOTES.map((note) => (
                  <button key={note} type="button" onClick={() => setReceived(String(note))} className={choice(cash === note)}>
                    {note.toLocaleString()}
                  </button>
                ))}
              </div>
              <p className="flex justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm font-extrabold text-emerald-800">
                <span>Change</span>
                <span>{money(cash ? changeDue(cash, cashOwed) : 0)}</span>
              </p>
            </div>
            <div className="grid grid-cols-3 gap-1.5" aria-label="Number pad">
              {KEYS.map((key) => (
                <button key={key} type="button" onClick={() => press(key)} aria-label={key === "back" ? "Delete digit" : key} className={choice(false)}>
                  {key === "back" ? <Delete className="mx-auto h-4 w-4" /> : key}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <label className="font-semibold text-zinc-600">
            Tip
            <input type="number" min={0} value={tip} onChange={(e) => setTip(e.target.value)} placeholder="0" className={`${field} mt-1`} />
          </label>
          <label className="font-semibold text-zinc-600">
            Email the receipt (optional)
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="guest@example.com" className={`${field} mt-1`} />
          </label>
        </div>
        {canHandOver && (
          <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700">
            <input type="checkbox" checked={handOver} onChange={(e) => setHandOver(e.target.checked)} />
            Quick sale: handed over now, nothing for the kitchen
          </label>
        )}
      </div>
    </Modal>
  );
}
