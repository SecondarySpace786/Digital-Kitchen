"use client";

import React, { useMemo, useState } from "react";
import { Users, Wallet, Check, AlertCircle } from "lucide-react";
import {
  calculateSplitBill,
  type SplitBillMode,
  type SplitLineItem,
} from "@/lib/cx/split-bill";
import { cxT, type CxLanguage } from "@/lib/cx/i18n";
import { cn, formatCurrency } from "@/lib/utils";

const MODES: Array<{ id: SplitBillMode; labelKey: "payFull" | "splitEqually" | "payMyItems" | "paySelectedItems" | "customAmount" | "payForOther" | "splitShared" }> = [
  { id: "FULL", labelKey: "payFull" },
  { id: "EQUAL", labelKey: "splitEqually" },
  { id: "MY_ITEMS", labelKey: "payMyItems" },
  { id: "SELECTED_ITEMS", labelKey: "paySelectedItems" },
  { id: "SPLIT_SHARED", labelKey: "splitShared" },
  { id: "FOR_GUEST", labelKey: "payForOther" },
  { id: "CUSTOM", labelKey: "customAmount" },
];

const TIP_PRESETS = [0, 5, 10, 15];

interface GuestSplitBillCalculatorProps {
  currency: string;
  lang?: CxLanguage;
  items: SplitLineItem[];
  billSubtotal: number;
  billTax: number;
  billServiceCharge: number;
  billDiscount: number;
  paidAmount: number;
  onApplyAmount?: (baseAmount: number, tipAmount: number, label: string) => void;
}

export function GuestSplitBillCalculator({
  currency,
  lang = "en",
  items,
  billSubtotal,
  billTax,
  billServiceCharge,
  billDiscount,
  paidAmount,
  onApplyAmount,
}: GuestSplitBillCalculatorProps) {
  const [mode, setMode] = useState<SplitBillMode>("FULL");
  const [splitWays, setSplitWays] = useState(2);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customAmount, setCustomAmount] = useState("");
  const [tipPercent, setTipPercent] = useState(0);

  const guestNames = useMemo(
    () => Array.from(new Set(items.map((i) => i.guestName).filter(Boolean))),
    [items]
  );
  const [targetGuest, setTargetGuest] = useState(guestNames[0] ?? "");

  const result = useMemo(
    () =>
      calculateSplitBill({
        mode,
        items,
        billSubtotal,
        billTax,
        billServiceCharge,
        billDiscount,
        paidAmount,
        splitWays,
        selectedItemIds: selectedIds,
        targetGuestName: targetGuest,
        customAmount: customAmount ? Number(customAmount) : 0,
        tipPercent,
      }),
    [
      mode,
      items,
      billSubtotal,
      billTax,
      billServiceCharge,
      billDiscount,
      paidAmount,
      splitWays,
      selectedIds,
      targetGuest,
      customAmount,
      tipPercent,
    ]
  );

  const toggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
            <Wallet className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {cxT(lang, "splitBillTitle")}
            </h4>
            <p className="text-[11px] text-zinc-500">
              {cxT(lang, "remainingBalance")}:{" "}
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                {formatCurrency(result.remainingBill, currency)}
              </span>
            </p>
          </div>
        </div>
        <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          <Users className="mr-1 inline h-3 w-3" />
          {Math.max(1, guestNames.length)}
        </span>
      </div>

      {/* Mode chips */}
      <div className="flex flex-wrap gap-1.5">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={cn(
              "cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors",
              mode === m.id
                ? "bg-zinc-900 text-white"
                : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
            )}
          >
            {cxT(lang, m.labelKey)}
          </button>
        ))}
      </div>

      {/* Mode controls */}
      {(mode === "EQUAL" || mode === "SPLIT_SHARED") && (
        <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Split ways
          </span>
          <div className="flex items-center gap-2">
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setSplitWays(n)}
                className={cn(
                  "h-7 w-7 cursor-pointer rounded-lg text-xs font-bold transition-colors",
                  splitWays === n
                    ? "bg-amber-600 text-white"
                    : "bg-white text-zinc-700 border border-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700"
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === "SELECTED_ITEMS" && (
        <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-zinc-200 p-2 dark:border-zinc-800">
          {items.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleItem(item.id)}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                  checked
                    ? "bg-amber-50 text-amber-900 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800"
                    : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                )}
              >
                <span className="flex items-center gap-2 truncate">
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      checked
                        ? "border-amber-600 bg-amber-600 text-white"
                        : "border-zinc-300 dark:border-zinc-600"
                    )}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <span className="truncate font-medium">{item.label}</span>
                  <span className="text-[10px] text-zinc-400">{item.guestName}</span>
                </span>
                <span className="shrink-0 font-semibold">
                  {formatCurrency(item.amount, currency)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {mode === "FOR_GUEST" && guestNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {guestNames.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setTargetGuest(g)}
              className={cn(
                "cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium",
                targetGuest === g
                  ? "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                  : "border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
              )}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {mode === "CUSTOM" && (
        <input
          type="number"
          min="0"
          step="0.01"
          value={customAmount}
          onChange={(e) => setCustomAmount(e.target.value)}
          placeholder={`Max ${result.remainingBill.toFixed(2)}`}
          className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500/40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />
      )}

      {/* Tip selector */}
      <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
          {cxT(lang, "tip")}
        </span>
        <div className="flex items-center gap-1.5">
          {TIP_PRESETS.map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => setTipPercent(pct)}
              className={cn(
                "cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors",
                tipPercent === pct
                  ? "bg-amber-600 text-white"
                  : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
              )}
            >
              {pct === 0 ? "None" : `${pct}%`}
            </button>
          ))}
        </div>
      </div>

      {result.warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{result.warnings.join(" ")}</span>
        </div>
      )}

      {/* Breakdown */}
      <div className="space-y-1 rounded-xl bg-zinc-50 p-3 text-xs dark:bg-zinc-900">
        <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
          <span>{cxT(lang, "subtotal")}</span>
          <span>{formatCurrency(result.allocatedSubtotal, currency)}</span>
        </div>
        {result.allocatedTax > 0 && (
          <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
            <span>{cxT(lang, "tax")}</span>
            <span>{formatCurrency(result.allocatedTax, currency)}</span>
          </div>
        )}
        {result.allocatedServiceCharge > 0 && (
          <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
            <span>{cxT(lang, "serviceCharge")}</span>
            <span>{formatCurrency(result.allocatedServiceCharge, currency)}</span>
          </div>
        )}
        {result.tipAmount > 0 && (
          <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
            <span>{cxT(lang, "tip")} ({tipPercent}%)</span>
            <span>{formatCurrency(result.tipAmount, currency)}</span>
          </div>
        )}
        <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-sm font-bold text-zinc-900 dark:border-zinc-700 dark:text-zinc-100">
          <span>{cxT(lang, "total")}</span>
          <span>{formatCurrency(result.finalPayable, currency)}</span>
        </div>
      </div>

      {onApplyAmount && result.basePayable > 0 && (
        <button
          type="button"
          onClick={() => onApplyAmount(result.basePayable, result.tipAmount, mode)}
          className="h-10 w-full cursor-pointer rounded-xl bg-zinc-900 text-xs font-semibold text-white transition-colors hover:bg-zinc-800"
        >
          Apply {formatCurrency(result.finalPayable, currency)} to Checkout
        </button>
      )}
    </div>
  );
}
