"use client";

import React from "react";
import { Award, Copy, QrCode, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

interface DigitalMembershipCardProps {
  restaurantName: string;
  customerName: string;
  membershipId: string;
  tierName: string;
  accentColor?: string;
  availablePoints: number;
  progressPercent: number;
  nextTierName?: string | null;
  spendRemaining?: number;
  currency?: string;
  referralCode?: string;
}

export function DigitalMembershipCard({
  restaurantName,
  customerName,
  membershipId,
  tierName,
  accentColor = "#d97706",
  availablePoints,
  progressPercent,
  nextTierName,
  spendRemaining = 0,
  currency = "PKR",
  referralCode,
}: DigitalMembershipCardProps) {
  const { toast } = useToast();

  const copyRef = () => {
    if (!referralCode) return;
    navigator.clipboard?.writeText(referralCode);
    toast({ variant: "success", title: `Copied ${referralCode}` });
  };

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-white shadow-lg"
      style={{
        backgroundImage: `radial-gradient(circle at top right, ${accentColor}55, transparent 55%)`,
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-amber-400">
            <Sparkles className="h-3.5 w-3.5" />
            {restaurantName}
          </p>
          <h3 className="mt-1 text-lg font-bold tracking-tight">{customerName}</h3>
          <p className="font-mono text-xs text-zinc-400">{membershipId}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
            style={{ backgroundColor: accentColor }}
          >
            <Award className="h-3 w-3" />
            {tierName}
          </span>
          <div className="mt-1 flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-amber-300" title="Opaque membership reference QR">
            <QrCode className="h-5 w-5" />
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-zinc-400">Available Points</p>
          <p className="text-2xl font-extrabold text-amber-400">{availablePoints.toLocaleString()}</p>
        </div>
        {referralCode && (
          <button
            type="button"
            onClick={copyRef}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-mono text-white hover:bg-white/20"
          >
            {referralCode}
            <Copy className="h-3 w-3" />
          </button>
        )}
      </div>

      <div className="mt-4 space-y-1">
        <div className="flex justify-between text-[10px] text-zinc-400">
          <span>{nextTierName ? `Progress to ${nextTierName}` : "Top Tier Unlocked"}</span>
          <span>{progressPercent}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
          />
        </div>
        {nextTierName && spendRemaining > 0 && (
          <p className="text-[10px] text-zinc-400">
            {currency} {spendRemaining.toLocaleString()} remaining to unlock {nextTierName}
          </p>
        )}
      </div>
    </div>
  );
}
