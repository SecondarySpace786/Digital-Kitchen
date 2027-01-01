"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { decideSale } from "@/lib/offline/sync";
import type { LocalSale } from "@/lib/offline/records";
import { placeLabel } from "@/lib/order-place";
import { cn, formatCurrency } from "@/lib/utils";
import type { OfflineDecision } from "@/lib/validations/offline";
import { explainProblem } from "./problems";

type Choice = OfflineDecision["prices"] | "REMOVE";

/** Shows what the cashier recorded beside what the server says now, and lets a supervisor decide. */
export function ReviewModal({ sale, supervisor, reachable, onClose, onRetry }: { sale: LocalSale; supervisor: boolean; reachable: boolean; onClose: () => void; onRetry: () => void }) {
  const { toast } = useToast();
  const money = (value: number) => formatCurrency(value, sale.slip.currency);
  const facts = (sale.problem?.facts ?? {}) as { was?: number; now?: number; due?: number };
  const now = facts.now ?? facts.due;
  const isOrder = Boolean(sale.sale.draft);
  const extraCash = now !== undefined && sale.cash > now;
  const [choice, setChoice] = useState<Choice | null>(null);
  const [extra, setExtra] = useState<OfflineDecision["extra"]>("RETURNED");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const removable = supervisor || sale.cash === 0;

  const options: [Choice, string, string][] = [
    ...(supervisor && isOrder ? [["AS_SOLD", "Record it as it was sold", `The order is saved with the prices the guest saw: ${money(sale.total)}.`] as [Choice, string, string]] : []),
    ...(supervisor ? [["CURRENT", isOrder ? "Record it at today's prices" : "Record what is still owed", now !== undefined ? `The bill becomes ${money(now)}.` : "The server works out the bill again."] as [Choice, string, string]] : []),
    ...(removable ? [["REMOVE", "Do not record it", sale.cash ? `${money(sale.cash)} in cash was collected. Say what happened to it.` : "Nothing was collected."] as [Choice, string, string]] : []),
  ];

  const decide = async () => {
    if (!choice) return;
    setBusy(true);
    const answer = await decideSale(sale, choice === "REMOVE" ? { discard: reason } : { decision: { prices: choice, extra, reason } });
    setBusy(false);
    if (answer.kind === "lost") return toast({ variant: "error", title: "The server did not answer", description: "Nothing changed here. Trying again is safe." });
    if (answer.kind === "refused") return toast({ variant: "error", title: answer.message });
    if (answer.reply.status === "REVIEW") return toast({ variant: "error", title: answer.reply.message });
    toast({ variant: "success", title: answer.reply.status === "SYNCED" ? `Recorded as ${answer.reply.orderNumber ?? "paid"}` : "Removed. The reason is on file." });
    onClose();
  };

  return (
    <Modal open size="lg" onClose={onClose} title={`${sale.localReference} needs a decision`} description={`${sale.userName || "Staff"} · ${new Date(sale.takenAt).toLocaleString()}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button variant="outline" disabled={!reachable || busy} onClick={onRetry}>Try again</Button>
          {options.length > 0 && <Button variant={choice === "REMOVE" ? "danger" : "secondary"} isLoading={busy} disabled={!reachable || !choice || reason.trim().length < 3} onClick={() => void decide()}>Confirm</Button>}
        </>
      }>
      <div className="space-y-4 text-xs">
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-900">{explainProblem(sale.problem)}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 p-3">
            <p className="font-bold text-zinc-900">Recorded on this device</p>
            <p className="mt-1 text-zinc-600">{isOrder ? placeLabel(sale.slip.orderType, sale.slip.tableNumber) : `Payment for ${sale.slip.orderNumber}`}</p>
            {sale.slip.items.map((item, i) => <p key={i} className="text-zinc-600">{item.quantity} x {item.name} · {money(item.total)}</p>)}
            <p className="mt-1 font-semibold text-zinc-900">Bill {money(sale.total)} · Cash {money(sale.cash)}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 p-3">
            <p className="font-bold text-zinc-900">On the server now</p>
            <p className="mt-1 text-zinc-600">{sale.problem?.message ?? "No details."}</p>
            {now !== undefined && <p className="mt-1 font-semibold text-zinc-900">{isOrder ? "Bill" : "Still owed"} {money(now)}</p>}
          </div>
        </div>
        {!supervisor && <p className="font-semibold text-zinc-700">A manager or the owner can decide this after signing in on this device.</p>}
        {options.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-1 font-bold text-zinc-900">What should happen?</legend>
            {options.map(([id, label, help]) => (
              <label key={id} className={cn("flex cursor-pointer gap-2 rounded-xl border p-3", choice === id ? "border-amber-600 bg-amber-50" : "border-zinc-200")}>
                <input type="radio" name="decision" checked={choice === id} onChange={() => setChoice(id)} className="mt-0.5" />
                <span><span className="block font-bold text-zinc-900">{label}</span><span className="text-zinc-600">{help}</span></span>
              </label>
            ))}
            {choice === "CURRENT" && extraCash && (
              <label className="block font-semibold text-zinc-700">
                The extra {money(sale.cash - now)} was
                <select value={extra} onChange={(e) => setExtra(e.target.value as typeof extra)} className="mt-1 h-10 w-full rounded-xl border border-zinc-200 bg-white px-3">
                  <option value="RETURNED">given back to the guest</option>
                  <option value="TIP">kept as a tip</option>
                </select>
              </label>
            )}
            {choice && (
              <label className="block font-semibold text-zinc-700">
                Reason
                <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="mt-1 h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 outline-none focus:border-amber-500" />
              </label>
            )}
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
