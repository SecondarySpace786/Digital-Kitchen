"use client";

import React from "react";
import { Award, CheckCircle2, Gift, TrendingUp } from "lucide-react";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { Button } from "@/components/ui/Button";
import { RewardsView } from "@/features/rewards/RewardsView";
import type { OfferChoiceState } from "@/features/rewards/useOffers";
import type { Rewards } from "@/features/rewards/useRewards";
import { cn } from "@/lib/utils";
import type { getGuestLoyaltyStatus } from "@/services/guest.service";
import { useGuest } from "../guest-context";
import { CARD } from "../parts";
import { IdentityCard } from "./IdentityCard";

export type Loyalty = Awaited<ReturnType<typeof getGuestLoyaltyStatus>>;

/** Shown until the rewards tables exist. */
function SimpleRewards({ loyalty, onUse }: { loyalty: Loyalty | null; onUse: () => void }) {
  const { t, data } = useGuest();
  const threshold = loyalty?.rewardThreshold ?? 50;
  const percent = loyalty?.rewardDiscountPercent ?? 15;
  const points = loyalty?.loyaltyPoints ?? 0;
  return (
    <div className="space-y-4">
      <section className="rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700"><Award className="h-3.5 w-3.5" />{t("tabRewards")}</p>
            <p className="mt-1 text-sm font-semibold leading-relaxed text-zinc-900">{t("pointsHow", { n: threshold, p: percent })}</p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-600 text-white shadow-sm"><Gift className="h-6 w-6" /></div>
        </div>
        {loyalty ? (
          <div className="mt-4 rounded-2xl border border-amber-200/80 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-2xl font-black text-zinc-900"><AnimatedCounter value={points} /> <span className="text-xs font-semibold text-zinc-500">/ {threshold} {t("points")}</span></p>
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold", loyalty.canRedeem ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>
                {loyalty.canRedeem ? <CheckCircle2 className="h-3 w-3" /> : <TrendingUp className="h-3 w-3" />}{loyalty.canRedeem ? t("rewardReady") : t("pointsToGo", { n: threshold - points })}
              </span>
            </div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-100"><div className={cn("motion-fill h-full rounded-full", loyalty.canRedeem ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${Math.min(100, (points / threshold) * 100)}%` }} /></div>
            {loyalty.canRedeem && data.cx.guestOrderingEnabled && <Button size="sm" className="mt-3 h-10 w-full" onClick={onUse}>{t("useReward")}</Button>}
          </div>
        ) : <p className="mt-3 text-xs text-zinc-600">{t("verifiedPoints")}</p>}
      </section>
      <IdentityCard />
      {!!loyalty?.transactions.length && (
        <section className={CARD}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">{t("pointsHistory")}</h3>
          <ul className="mt-3 space-y-2">
            {loyalty.transactions.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-3 py-2 text-xs">
                <span className="min-w-0"><span className="block break-words font-medium text-zinc-800">{entry.reason}</span><span className="text-[10px] text-zinc-500">{new Date(entry.createdAt).toLocaleDateString("en-GB")}</span></span>
                <span dir="ltr" className={cn("font-bold", entry.pointsDelta >= 0 ? "text-emerald-600" : "text-amber-700")}>{entry.pointsDelta >= 0 ? "+" : ""}{entry.pointsDelta}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function RewardsPanel({ rewards, offers, loyalty, onUse }: { rewards: Rewards; offers: OfferChoiceState; loyalty: Loyalty | null; onUse: () => void }) {
  const guest = useGuest();
  if (rewards.off) return <SimpleRewards loyalty={loyalty} onUse={onUse} />;
  return (
    <RewardsView
      rewards={rewards} words={guest} slug={guest.slug} chosen={offers.choice} identity={<IdentityCard />}
      onUse={guest.data.cx.guestOrderingEnabled ? (use) => { offers.use(use); onUse(); } : undefined}
    />
  );
}
