"use client";

import React, { useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { messageOf } from "@/features/complaints/request";
import { ENTRY_TYPES, type EntryType } from "@/lib/loyalty/program";
import { cn } from "@/lib/utils";

/** Runs one change at a time and says how it went. Resolves to true when it worked. */
export function useAction() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, success?: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      await work();
      if (success) toast({ variant: "success", title: success });
      return true;
    } catch (error) {
      toast({ variant: "error", title: messageOf(error) });
      return false;
    } finally { setBusy(false); }
  };
  return { busy, run };
}

export const signed = (points: number) => `${points > 0 ? "+" : ""}${points.toLocaleString()}`;
export const Points = ({ value }: { value: number }) => <span className={cn("font-bold tabular-nums", value > 0 ? "text-emerald-700" : value < 0 ? "text-rose-700" : "text-zinc-600")}>{signed(value)}</span>;
export const typeLabel = (type: string) => ENTRY_TYPES[type as EntryType] ?? type;

export const VOUCHER_STATUS: Record<string, string> = { ACTIVE: "Ready to use", HELD: "On an order", USED: "Used", EXPIRED: "Expired", CANCELLED: "Cancelled" };
export const SOURCE: Record<string, string> = { REWARD: "Reward Store", STAMP: "Stamp card", REFERRAL: "Invitation", BIRTHDAY: "Birthday", ANNIVERSARY: "Anniversary", AUTOMATION: "Automation", RECOVERY: "Service recovery", STAFF: "Given by staff", CAMPAIGN: "Campaign", LEVEL: "Membership level" };

export const LINK = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50";
/** Adds and removes a value from a list. */
export const flip = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

export function Chips<T extends string | number>({ label, options, value, onChange, hint }: { label: string; options: readonly (readonly [T, string])[]; value: T[]; onChange: (value: T[]) => void; hint?: string }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-semibold text-zinc-700">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([id, text]) => <button key={id} type="button" aria-pressed={value.includes(id)} onClick={() => onChange(flip(value, id))} className={cn("min-h-9 cursor-pointer rounded-full border px-3 text-xs font-semibold", value.includes(id) ? "border-amber-600 bg-amber-50 text-amber-900" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50")}>{text}</button>)}
      </div>
      {hint && <p className="text-[11px] text-zinc-500">{hint}</p>}
    </fieldset>
  );
}

export const Check = ({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) => (
  <label className="flex min-h-10 cursor-pointer items-start gap-2 py-1.5 text-xs font-semibold text-zinc-700"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600" /><span>{label}{hint && <span className="block font-normal text-zinc-500">{hint}</span>}</span></label>
);
