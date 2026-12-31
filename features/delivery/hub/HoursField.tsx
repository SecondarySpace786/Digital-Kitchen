"use client";

import React from "react";
import { FIELD } from "@/features/complaints/parts";
import { Check, Chips } from "@/features/loyalty/shared";
import type { Hours } from "@/lib/delivery/settings";
import { cn } from "@/lib/utils";

export const METHODS: [string, string][] = [["CASH", "Cash"], ["CARD", "Card"], ["BANK_TRANSFER", "Bank transfer"], ["EASYPAISA", "Easypaisa"], ["JAZZCASH", "JazzCash"], ["APPLE_PAY", "Apple Pay"], ["GOOGLE_PAY", "Google Pay"]];
const DAYS: [number, string][] = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]];

export function HoursField({ label, hint, value, onChange }: { label: string; hint: string; value: Hours | null; onChange: (value: Hours | null) => void }) {
  return (
    <div className="space-y-2">
      <Check label={label} hint={hint} checked={!!value} onChange={(on) => onChange(on ? { days: [0, 1, 2, 3, 4, 5, 6], from: "11:00", to: "23:00" } : null)} />
      {value && <><Chips label="Days" options={DAYS} value={value.days} onChange={(days) => onChange({ ...value, days })} /><div className="flex items-center gap-2 text-xs"><input type="time" required aria-label={`${label} from`} value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} className={cn(FIELD, "w-auto")} />to<input type="time" required aria-label={`${label} until`} value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} className={cn(FIELD, "w-auto")} /></div></>}
    </div>
  );
}
