"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import React, { useCallback, useState } from "react";
import { Award, CheckCircle2, Gift, Sparkles, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

export interface GuestLoyaltyStatus {
  found: boolean;
  email: string;
  name: string | null;
  loyaltyPoints: number;
  totalVisits: number;
  rewardThreshold: number;
  rewardDiscountPercent: number;
  canRedeem: boolean;
  transactions: Array<{
    id: string;
    pointsDelta: number;
    reason: string;
    createdAt: string;
  }>;
}

export function GuestRewardsPanel({
  slug,
  token,
  guestEmail,
  onEmailChange,
  loyaltyStatus,
  onStatusLoaded,
  onApplyRewardToCart,
}: {
  slug: string;
  token: string;
  guestEmail: string;
  onEmailChange: (email: string) => void;
  loyaltyStatus: GuestLoyaltyStatus | null;
  onStatusLoaded: (status: GuestLoyaltyStatus) => void;
  onApplyRewardToCart: () => void;
}) {
  const { toast } = useToast();
  const [emailInput, setEmailInput] = useState(guestEmail);
  const [loading, setLoading] = useState(false);

  const checkPoints = useCallback(
    async (targetEmail: string, silent = false) => {
      const cleaned = targetEmail.trim().toLowerCase();
      if (!cleaned) return;
      setLoading(true);
      try {
        const res = await fetch(
          `/api/public/r/${slug}/t/${token}/loyalty?email=${encodeURIComponent(
            cleaned
          )}`
        );
        const payload = await res.json();
        if (!res.ok) {
          if (!silent) {
            toast({
              variant: "error",
              title: "Could not check points",
              description: payload?.error?.message ?? "Enter a valid email address.",
            });
          }
          return;
        }
        onEmailChange(cleaned);
        onStatusLoaded(payload);
      } catch {
        if (!silent) {
          toast({
            variant: "error",
            title: "Network error",
            description: "Unable to load loyalty balance right now.",
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [onEmailChange, onStatusLoaded, slug, toast, token]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await checkPoints(emailInput);
  };

  const points = loyaltyStatus?.loyaltyPoints ?? 0;
  const threshold = loyaltyStatus?.rewardThreshold ?? 50;
  const discountPct = loyaltyStatus?.rewardDiscountPercent ?? 15;
  const progressPct = Math.min(100, Math.round((points / threshold) * 100));
  const pointsNeeded = Math.max(0, threshold - points);

  return (
    <div className="space-y-4">
      {/* Hero Points Card */}
      <div className="rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700">
              <Award className="h-3.5 w-3.5" />
              TableOS Loyalty Club
            </p>
            <h2 className="mt-1 text-xl font-black text-zinc-900">
              Earn Points, Unlock {discountPct}% Off
            </h2>
            <p className="mt-1 text-xs text-zinc-600">
              Get <span className="font-bold text-zinc-900">+10 pts</span> on every
              order and <span className="font-bold text-zinc-900">+5 pts</span> on
              every review. Reach {threshold} pts to unlock {discountPct}% off your
              next order!
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-600 text-white shadow-sm">
            <Gift className="h-6 w-6" />
          </div>
        </div>

        {/* Email Lookup Form */}
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            type="email"
            required
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="Enter your email to check or save points..."
            className="flex-1 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-amber-500"
          />
          <Button type="submit" size="sm" isLoading={loading} className="h-9 px-4">
            Check Points
          </Button>
        </form>

        {/* Progress Bar */}
        {loyaltyStatus && (
          <div className="mt-4 rounded-2xl border border-amber-200/80 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2.5 sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-zinc-500 break-words">
                  {loyaltyStatus.name
                    ? `${loyaltyStatus.name} (${loyaltyStatus.email})`
                    : loyaltyStatus.email}
                </p>
                <p className="mt-0.5 text-2xl font-black text-zinc-900">
                  <AnimatedCounter value={points} />{" "}
                  <span className="text-xs font-semibold text-zinc-500">
                    / {threshold} pts
                  </span>
                </p>
              </div>
              <div className="flex flex-col items-end shrink-0 text-right">
                <span
                  className={cn(
                    "inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold",
                    loyaltyStatus.canRedeem
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  )}
                >
                  {loyaltyStatus.canRedeem ? (
                    <>
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      <span>Reward Unlocked!</span>
                    </>
                  ) : (
                    <>
                      <TrendingUp className="h-3 w-3 shrink-0" />
                      <span>{pointsNeeded} pts to go</span>
                    </>
                  )}
                </span>
                <p className="mt-1 text-[11px] text-zinc-500 whitespace-nowrap">
                  {loyaltyStatus.totalVisits} visit
                  {loyaltyStatus.totalVisits === 1 ? "" : "s"}
                </p>
              </div>
            </div>

            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100">
              <div
                className={cn(
                  "motion-fill h-full rounded-full",
                  loyaltyStatus.canRedeem ? "bg-emerald-500" : "bg-amber-500"
                )}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {loyaltyStatus.canRedeem && (
              <div className="motion-enter mt-3 flex flex-col gap-2 rounded-xl bg-emerald-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  Redeem {threshold} pts for {discountPct}% off your next order!
                </div>
                <Button size="sm" onClick={onApplyRewardToCart}>
                  Apply in Cart
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Points History */}
      {loyaltyStatus && loyaltyStatus.transactions.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            Recent Points Activity
          </h3>
          <div className="mt-3 space-y-2">
            {loyaltyStatus.transactions.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-medium text-zinc-800">{tx.reason}</p>
                  <p className="text-[10px] text-zinc-400">
                    <TimeAgo date={tx.createdAt} />
                  </p>
                </div>
                <span
                  className={cn(
                    "font-bold",
                    tx.pointsDelta >= 0 ? "text-emerald-600" : "text-amber-700"
                  )}
                >
                  {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} pts
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
